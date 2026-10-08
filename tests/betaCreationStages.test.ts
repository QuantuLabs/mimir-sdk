import assert from "node:assert/strict";
import { buildMimirBetaClassicAtomicLiteSnapshotInstruction, buildMimirBetaSampledSnapshotInstruction, buildMimirBetaMixedPointSnapshotInstruction } from "../src/beta/liveAbi.js";
import { decodeRefreshClassicMixedBoundedSnapshotV1Data } from "../src/instructions.js";
import fs from "node:fs";
import { deriveMimirOneCharAllowancePda } from "../src/beta/oneChar.js";
import { webcrypto } from "node:crypto";
import { address, getProgramDerivedAddress, type Address } from "@solana/kit";
import { getAddressFromPublicKey } from "@solana/addresses";
import bs58 from "bs58";
import { getCompiledTransactionMessageDecoder, getCompiledTransactionMessageEncoder } from "@solana/transaction-messages";
import { getTransactionDecoder } from "@solana/transactions";
import {
  buildMimirBetaClassicSourceArtifacts,
  canonicalizeMimirBetaCompositeComponents,
  computeMimirBetaClassicPlanHash,
  computeMimirBetaTickerTariff,
  deriveMimirBetaCanonicalPdas,
  deriveMimirBetaClassicFeedId,
  deriveMimirBetaFeedPdas,
  deriveMimirBetaPda,
  deriveMimirBetaTickerPda,
  encodeMimirBetaTicker,
  parseMimirBetaIntegerQuantityX64,
} from "../src/beta/abi.js";
import {
  MIMIR_BETA_AGENT_URI_MAX_UTF8_BYTES,
  prepareMimirBetaCompositeFeed,
  prepareMimirBetaConfiguredCompositeActivation,
  prepareMimirBetaSimpleFeed,
  type MimirBetaCompositeComponentInput,
} from "../src/beta/creation.js";
import { assertMimirBetaSourceAdapterVersions } from "../src/beta/context.js";
import {
  MIMIR_BETA_MPL_CORE_PROGRAM_ID,
  MIMIR_BETA_SYSTEM_PROGRAM_ID,
} from "../src/beta/deployment.js";
import { MIMIR_BETA_SPL_TOKEN_PROGRAM_ID, MIMIR_BETA_TOKEN_2022_PROGRAM_ID } from "../src/beta/capture.js";
import { MIMIR_RENT_SYSVAR } from "../src/beta/rent.js";
const testRentSysvar = (() => { const data = new Uint8Array(17); const view = new DataView(data.buffer); view.setBigUint64(0, 100n, true); view.setFloat64(8, 1, true); return data; })();
import { MimirBetaCollateralRequiredError, MimirBetaConversionUnavailableError, MimirBetaError, MimirBetaSimulationError, mimirBetaSimulationFailure } from "../src/beta/errors.js";
import { decodeMimirCompositeConfig } from "../src/beta/codecs.js";
import type { MimirBetaEligiblePool } from "../src/beta/discovery.js";
import { createMimir8004IdentityAdapter } from "../src/beta/identity8004.js";
import { observeMimirBetaReceipt, verifyMimirBetaFinalizedReceiptEvidence } from "../src/beta/reconciliation.js";
import { decodeMimirBetaFinalizedTransactionResponse } from "../src/beta/rpc.js";
import { compileMimirBetaTransactionV1, MIMIR_BETA_TRANSACTION_V1_CONFIG } from "../src/beta/transactionV1.js";
import {
  assertMimirBetaFusedSignedTransaction,
  authenticateMimirBetaReviewedStep,
  createDraftHash,
  createExpectedWritesHash,
  createMimirBetaStageReceipt,
  createReviewHash,
  createStepIntentHash,
  reconcileStepReceipts,
  type MimirBetaExpectedWrite,
  type MimirBetaPlanStep,
  type MimirBetaPreparedConfiguredCompositeActivation,
  type MimirBetaPreparedStep,
  type MimirBetaStageReceipt,
  type MimirBetaStepId,
} from "../src/beta/review.js";
import { addressBytes, base64, bytesAddress, concatBytes, fromBase64, hex, sha256, utf8 } from "../src/beta/bytes.js";
import { conservativeMintOracleSourceConfigFloor } from "../src/math.js";
import { decodeMimirBetaLiveFeed, decodeMimirBetaLivePlan, decodeMimirBetaLiveSource } from "../src/beta/liveAbi.js";
import { buildTestSnapshotHeader, buildTestSourceConfigHeader, buildTestSourceObservationRingHeader } from "../src/fixtures.js";
import { SOURCE_RING_DAMM_ONLYB_V1 } from "../src/codec.js";
import { COMPOSITE_SNAPSHOT_COMPONENT_LEN, COMPOSITE_SNAPSHOT_MAGIC, COMPOSITE_SNAPSHOT_OFFSETS,
  CONFIG_OFFSETS, FEED_COLLATERAL_LOCK_HEADER_LEN, FEED_COLLATERAL_LOCK_MAGIC, FEED_COLLATERAL_LOCK_OFFSETS,
  FeedCollateralLockStatus, METEORA_DLMM_PROGRAM_ID, OFFSETS, PLAN_OFFSETS, RING_OFFSETS, SOURCE_OFFSETS,
  TWAP_OFFSETS, VERSION_V0 } from "../src/constants.js";
import { canonicalAddress } from "../src/internal/canonicalAuthority.js";

const rawAddr = (byte: number) => bytesAddress(Uint8Array.from({ length: 32 }, () => byte));
const receiptPayerKeys = await webcrypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"]) as CryptoKeyPair;
const receiptPayer = await getAddressFromPublicKey(receiptPayerKeys.publicKey);
const rpcEvents: { method: string; commitment: string }[] = [];
const addr = (byte: number) => byte === 1 ? receiptPayer : rawAddr(byte);
const associatedTokenProgramId = address(canonicalAddress("SPL_ASSOCIATED_TOKEN"));
const deriveAssociatedTokenAddress = async (owner: Address, tokenProgram: Address, mint: Address) =>
  (await getProgramDerivedAddress({ programAddress: associatedTokenProgramId,
    seeds: [addressBytes(owner), addressBytes(tokenProgram), addressBytes(mint)] }))[0];
const feeOnlyRewrite = (message: Uint8Array) => {
  const compiled = getCompiledTransactionMessageDecoder().decode(message) as Extract<ReturnType<ReturnType<typeof getCompiledTransactionMessageDecoder>["decode"]>, { version: 1 }>;
  assert.equal(compiled.configMask, 15);
  return new Uint8Array(getCompiledTransactionMessageEncoder().encode({ ...compiled,
    configValues: [{ kind: "u64", value: 280_000n }, ...compiled.configValues.slice(1)] } as never));
};
async function signedStageReceipt(preparedStep: Parameters<typeof createMimirBetaStageReceipt>[0]["preparedStep"], attempt: 1 | 2 = 1,
  retryOfSignature: string | null = null): Promise<MimirBetaStageReceipt> {
  const signature = bs58.encode(new Uint8Array(await webcrypto.subtle.sign("Ed25519", receiptPayerKeys.privateKey, preparedStep.transaction.serializedMessage)));
  return createMimirBetaStageReceipt({ preparedStep, signature, attempt, retryOfSignature });
}
function finalizedActivationRpc(preparedStep: MimirBetaPreparedStep, receipt: MimirBetaStageReceipt,
  capture: { readonly addresses: readonly Address[]; readonly accounts: readonly ({ owner: Address; executable: boolean;
    lamports: bigint; data: Uint8Array } | null)[] }, slot: bigint, blockTime: bigint) {
  const message = getCompiledTransactionMessageDecoder().decode(preparedStep.transaction.serializedMessage);
  assert.equal(message.version, 1);
  if (message.version !== 1) throw new Error("expected Transaction v1");
  const signedBytes = preparedStep.transaction.serializedTransaction.slice();
  signedBytes.set(bs58.decode(receipt.signature), preparedStep.transaction.serializedMessage.length);
  const captured = new Map(capture.addresses.map((address, index) => [address, capture.accounts[index]!] as const));
  const writes = receipt.reviewedStep.step.expectedWrites;
  const writesByAddress = new Map(writes.map((write) => [write.address, write] as const));
  const deltas = new Map<Address, bigint>();
  for (const write of writes) {
    if (write.proof.kind === "account") {
      deltas.set(write.address, (write.proof.after.exists ? write.proof.after.lamports : 0n) - write.proof.before.lamports);
    } else if (write.proof.kind === "lamports") deltas.set(write.address, write.proof.programDeltaLamports);
    else assert.fail("configured payer activation must not burn collateral");
  }
  const payer = preparedStep.review.authority;
  const payerDelta = -[...deltas].reduce((sum, [address, delta]) => address === payer ? sum : sum + delta, 0n);
  const fee = 1n;
  const preBalances = message.staticAccounts.map((address) => {
    const write = writesByAddress.get(address);
    const post = captured.get(address) ?? null;
    if (address === payer) return (post?.lamports ?? 1n) + fee - payerDelta;
    if (write?.proof.kind === "account") return write.proof.before.lamports;
    if (write?.proof.kind === "lamports") return (post?.lamports ?? 1n) - write.proof.programDeltaLamports;
    return post?.lamports ?? 1n;
  });
  const postBalances = message.staticAccounts.map((address, index) => {
    if (address === payer) return preBalances[index]! - fee + payerDelta;
    const write = writesByAddress.get(address);
    if (write?.proof.kind === "account") return write.proof.after.exists ? write.proof.after.lamports : 0n;
    return captured.get(address)?.lamports ?? preBalances[index]!;
  });
  const rawTransaction = { slot: Number(slot), blockTime: Number(blockTime), version: 1,
    transaction: [base64(signedBytes), "base64"], meta: { err: null, fee: Number(fee), preBalances: preBalances.map(Number),
      postBalances: postBalances.map(Number), preTokenBalances: [], postTokenBalances: [],
      loadedAddresses: { writable: [], readonly: [] }, innerInstructions: null } };
  const calls = { transactions: 0, accountReads: 0 };
  const rpc: Parameters<typeof observeMimirBetaReceipt>[0]["rpc"] = {
    getTransaction(signature) {
      calls.transactions += 1; assert.equal(signature, receipt.signature); return { send: async () => rawTransaction };
    },
    getAccountInfo() { return { send: async () => null }; },
    getMultipleAccounts(addresses) {
      calls.accountReads += 1;
      return { send: async () => ({ context: { slot: Number(slot) }, value: addresses.map((address) => {
        const account = captured.get(address) ?? null;
        return account ? { owner: account.owner, executable: account.executable, lamports: Number(account.lamports),
          data: [base64(account.data), "base64"] } : null;
      }) }) };
    },
  };
  return { rpc, calls };
}
const code = (expected: MimirBetaError["code"]) => (error: unknown) => error instanceof MimirBetaError && error.code === expected;
const readU128 = (data: { readonly buffer: ArrayBufferLike; readonly byteOffset: number; readonly byteLength: number }, offset: number) => {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return view.getBigUint64(offset, true) | (view.getBigUint64(offset + 8, true) << 64n);
};

const clmmV1Registry = (versionMask: number) => ({ supportedAdapterMask: 2n, supportedAdapterVersionMasks: [0, versionMask, 0, 0, 0, 0, 0, 0] });
const pumpswapV1Registry = (versionMask: number) => ({ supportedAdapterMask: 1n << 6n, supportedAdapterVersionMasks: [0, 0, 0, 0, 0, 0, versionMask, 0] });
assert.throws(() => assertMimirBetaSourceAdapterVersions({ registry: clmmV1Registry(1), sources: [{ adapterType: 1, adapterVersion: 1 }] }), code("PLAN_STALE"));
assert.doesNotThrow(() => assertMimirBetaSourceAdapterVersions({ registry: clmmV1Registry(3), sources: [{ adapterType: 1, adapterVersion: 1 }] }));
assert.throws(() => assertMimirBetaSourceAdapterVersions({ registry: pumpswapV1Registry(1), sources: [{ adapterType: 6, adapterVersion: 1 }] }), code("PLAN_STALE"));
assert.doesNotThrow(() => assertMimirBetaSourceAdapterVersions({ registry: pumpswapV1Registry(3), sources: [{ adapterType: 6, adapterVersion: 1 }] }));

assert.deepEqual([1n, 2n, 10n, 11n].map(conservativeMintOracleSourceConfigFloor), [1n, 1n, 9n, 9n]);

assert.equal(parseMimirBetaIntegerQuantityX64("1"), 1n << 64n);
assert.equal(parseMimirBetaIntegerQuantityX64("18446744073709551615"), ((1n << 64n) - 1n) << 64n);
for (const invalid of ["", "0", "+1", "-1", "01", "1.0", "1e1", " 1", "18446744073709551616"]) {
  assert.throws(() => parseMimirBetaIntegerQuantityX64(invalid), code("INVALID_ARGUMENT"));
}

const common = {
  authority: addr(1), quoteMint: addr(2), ticker: "MIMIR", identity: { asset: addr(3), agentUri: "https://example.com/mimir/feed.json" },
  creatorCollateralTokenAccount: addr(4), displayName: "Composite Index",
};
const nativeSolMint = "So11111111111111111111111111111111111111112" as Address;
const classicPolicy = { profile: 0, riskTier: 1, priceExponent: -8, maxDispersionBps: 100,
  maxSourceActivityAgeSlots: 10, minCoverageRatioBps: 8000, maxConfidenceBps: 100,
  maxSnapshotAgeSlots: 20, anchorPolicyHash: new Uint8Array(32).fill(1), nativeExceptionHash: new Uint8Array(32).fill(2) };
const compositePolicy = { priceExponent: -8, maxSnapshotAgeSlots: 20, maxComponentSnapshotAgeSlots: 20,
  maxComponentConfidenceBps: 100, maxComponentDispersionBps: 100 };
for (const priceExponent of [-36, 19]) {
  await assert.rejects(() => prepareMimirBetaSimpleFeed({} as never, {
    ...common, baseMint: addr(6), pools: [], policy: { ...classicPolicy, priceExponent },
  }), code("NO_ELIGIBLE_POOLS"));
  await assert.rejects(() => prepareMimirBetaCompositeFeed({} as never, {
    ...common, components: [],
    policy: { ...compositePolicy, priceExponent },
  }), code("POOL_COUNT_OUT_OF_RANGE"));
}
for (const priceExponent of [20, 36]) {
  await assert.rejects(() => prepareMimirBetaSimpleFeed({} as never, {
    ...common, baseMint: addr(6), pools: [], policy: { ...classicPolicy, priceExponent },
  }), code("INVALID_ARGUMENT"));
  await assert.rejects(() => prepareMimirBetaCompositeFeed({} as never, {
    ...common, components: [{ feedId: addr(7), sourceConfig: addr(8), quantityX64: 1n }],
    policy: { ...compositePolicy, priceExponent },
  }), code("INVALID_ARGUMENT"));
}
for (const maxConfidenceBps of [1, 9_999]) {
  await assert.rejects(() => prepareMimirBetaSimpleFeed({} as never, {
    ...common, baseMint: addr(6), pools: [], policy: { ...classicPolicy, maxConfidenceBps },
  }), code("NO_ELIGIBLE_POOLS"));
}
for (const maxConfidenceBps of [0, 10_000]) {
  await assert.rejects(() => prepareMimirBetaSimpleFeed({} as never, {
    ...common, baseMint: addr(6), pools: [], policy: { ...classicPolicy, maxConfidenceBps },
  }), code("INVALID_ARGUMENT"));
}
assert.equal(MIMIR_BETA_AGENT_URI_MAX_UTF8_BYTES, 54);
const invalidAgentUris = ["   ", " https://example.com/mimir/feed.json", "https://example.com/mimir/feed.json ",
  "x".repeat(MIMIR_BETA_AGENT_URI_MAX_UTF8_BYTES + 1), "é".repeat(28)];
let dependencyAccesses = 0;
const forbiddenDependencies = new Proxy({}, { get() { dependencyAccesses += 1; throw new Error("dependency accessed"); } });
for (const agentUri of invalidAgentUris) {
  await assert.rejects(() => prepareMimirBetaSimpleFeed(forbiddenDependencies as never, {
    ...common, identity: { ...common.identity, agentUri }, baseMint: addr(6), pools: [], policy: classicPolicy,
  }), code("INVALID_ARGUMENT"));
  await assert.rejects(() => prepareMimirBetaCompositeFeed(forbiddenDependencies as never, {
    ...common, identity: { ...common.identity, agentUri },
    components: [{ feedId: addr(7), sourceConfig: addr(8), quantityX64: 1n }], policy: compositePolicy,
  }), code("INVALID_ARGUMENT"));
}
assert.equal(dependencyAccesses, 0);

for (const preserveDraftPoolEvidence of [null, 0, "true", [], {}]) {
  await assert.rejects(() => prepareMimirBetaSimpleFeed(forbiddenDependencies as never, {
    ...common, baseMint: addr(6), pools: [], policy: classicPolicy, preserveDraftPoolEvidence,
  } as never), code("INVALID_ARGUMENT"));
}
assert.equal(dependencyAccesses, 0, "malformed draft-evidence flags reject before dependency access");

await assert.rejects(() => prepareMimirBetaSimpleFeed(forbiddenDependencies as never, {
  ...common, identity: { ...common.identity, agentUri: "" }, baseMint: addr(6), pools: [], policy: classicPolicy,
}), code("NO_ELIGIBLE_POOLS"));
await assert.rejects(() => prepareMimirBetaCompositeFeed(forbiddenDependencies as never, {
  ...common, identity: { ...common.identity, agentUri: "" },
  components: [], policy: compositePolicy,
}), code("POOL_COUNT_OUT_OF_RANGE"));
assert.equal(dependencyAccesses, 0, "canonical empty agent URI reaches feed-specific validation without dependency access");

for (const displayName of ["", " name", "name ", "e\u0301", "a".repeat(251), "a\u0000b", "a\u202eb"]) {
  await assert.rejects(() => prepareMimirBetaCompositeFeed(forbiddenDependencies as never, {
    ...common, displayName, components: [{ feedId: addr(7), sourceConfig: addr(8), quantityX64: 1n }], policy: compositePolicy,
  }), code("INVALID_ARGUMENT"));
}
assert.equal(dependencyAccesses, 0, "invalid Composite display names reject before RPC/dependency access");

const exactBoundaryUri = `https://example.com/${"a".repeat(34)}`;
assert.equal(utf8(exactBoundaryUri).length, MIMIR_BETA_AGENT_URI_MAX_UTF8_BYTES);
await assert.rejects(() => prepareMimirBetaSimpleFeed(forbiddenDependencies as never, {
  ...common, identity: { ...common.identity, agentUri: exactBoundaryUri }, baseMint: addr(6), pools: [], policy: classicPolicy,
}), code("NO_ELIGIBLE_POOLS"));
await assert.rejects(() => prepareMimirBetaCompositeFeed(forbiddenDependencies as never, {
  ...common, identity: { ...common.identity, agentUri: exactBoundaryUri },
  components: [
    { feedId: addr(7), sourceConfig: addr(8), quantityX64: 0n },
    { feedId: addr(9), sourceConfig: addr(10), quantityX64: 1n },
  ], policy: compositePolicy,
}), (error: unknown) => error instanceof MimirBetaError && error.code === "INVALID_ARGUMENT" &&
  error.message.includes("quantity X64"));
assert.equal(dependencyAccesses, 0);

{
  const boostedPool = { family: "pumpswap", pool: addr(13), observedSlot: 5n };
  let rpcAccesses = 0;
  const boostDependencies = new Proxy({}, { get(_, key) {
    if (key === "discovery") return { revalidateSelectedPools: async ({ pools }: { pools: unknown[] }) =>
      ({ slot: 5n, pools, freshPools: [{ ...boostedPool, boostVaultLamports: 11_060_000_000n, maxBoostDriftBps: 50n }] }) };
    rpcAccesses += 1; throw new Error("dependency accessed");
  } });
  await assert.rejects(() => prepareMimirBetaSimpleFeed(boostDependencies as never, {
    ...common, baseMint: addr(6), pools: [boostedPool] as never, policy: classicPolicy,
  }), (error: unknown) => error instanceof MimirBetaError && error.code === "PUMPSWAP_BOOST_PENDING" && error.address === addr(13));
  assert.equal(rpcAccesses, 0, "a funded PumpSwap boost vault refuses creation before any RPC or transaction");
}

const identityAdapter = createMimir8004IdentityAdapter({
  cluster: "localnet", mimirProgramId: addr(10), agentRegistryProgramId: addr(11),
  mplCoreProgramId: MIMIR_BETA_MPL_CORE_PROGRAM_ID, systemProgramId: MIMIR_BETA_SYSTEM_PROGRAM_ID,
  physicalCollection: addr(12), collectionPointer: "c1:bafkreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
});
const protocolBoundaryUri = `https://example.com/${"é".repeat(115)}`;
assert.equal(utf8(protocolBoundaryUri).length, 250);
const register = await identityAdapter.buildRegister({ asset: common.identity.asset, authority: common.authority, agentUri: protocolBoundaryUri });
assert.deepEqual(register.data.subarray(0, 8), Uint8Array.of(177, 175, 96, 41, 59, 166, 13, 6));
assert.equal(new DataView(register.data.buffer, register.data.byteOffset + 8, 4).getUint32(0, true), 250);
assert.deepEqual(register.data.subarray(12, 262), utf8(protocolBoundaryUri));
assert.equal(register.data[262], 0);

await assert.rejects(() => prepareMimirBetaSimpleFeed({} as never, {
  ...common, baseMint: addr(6), pools: [],
  policy: classicPolicy,
}), code("NO_ELIGIBLE_POOLS"));
await assert.rejects(() => prepareMimirBetaCompositeFeed({} as never, {
  ...common, components: [
    { feedId: addr(7), sourceConfig: addr(8), quantityX64: 0n },
    { feedId: addr(9), sourceConfig: addr(10), quantityX64: 1n },
  ],
  policy: compositePolicy,
}), code("INVALID_ARGUMENT"));

const activation: MimirBetaPlanStep = {
  stepId: "classic:activate", stage: "mimir-create", ordinal: 0, prerequisiteStepIds: [],
  requiredSigners: [addr(1), addr(3)], expectedWrites: [],
};
const reconciled = reconcileStepReceipts({ draftHash: "1".repeat(64), steps: [activation], receipts: [], observations: [], observedSlot: 1n });
assert.equal(reconciled.action, "review-next-step");
assert.equal(reconciled.nextStepId, "classic:activate");
assert.equal(reconciled.steps.some((state) => state.stepId.includes("initialize")), false);
assert.deepEqual(activation.requiredSigners, [addr(1), addr(3)]);

const instructionDataHash = hex(await sha256(Uint8Array.of(1)));
async function reviewedReceipt(args: { kind: "classic" | "composite"; draftHash: string; step: MimirBetaPlanStep; marker: number }) {
  const expectedWritesHash = await createExpectedWritesHash(args.step.expectedWrites);
  const stepIntentHash = await createStepIntentHash({ draftHash: args.draftHash, step: args.step, expectedWritesHash });
  const reviewedTransaction = await compileMimirBetaTransactionV1({ feePayer: receiptPayer,
    recentBlockhash: bs58.encode(Uint8Array.from({ length: 32 }, () => args.marker)), lastValidBlockHeight: 50n,
    instructions: [{ programAddress: addr(20), accounts: [
      { address: args.step.expectedWrites[0]!.address, isSigner: false, isWritable: true },
      ...args.step.requiredSigners.slice(1).map((address) => ({ address, isSigner: true, isWritable: true })),
    ], data: Uint8Array.of(1) }] });
  const messageHash = reviewedTransaction.messageHash;
  const reviewBase = {
    schema: "mimir-beta-creation-review" as const, version: 1 as const, draftHash: args.draftHash, stepId: args.step.stepId,
    kind: args.kind, cluster: "localnet" as const, programId: addr(20), authority: receiptPayer, feedId: addr(21), feed: addr(22),
    identityAsset: addr(3), ticker: common.ticker, displayName: args.kind === "composite" ? common.displayName : null,
    requiredSigners: args.step.requiredSigners,
    instructions: [{ programAddress: addr(20), accounts: reviewedTransaction.instructions[0]!.accounts,
      dataBase64: "AQ==", dataSha256: instructionDataHash }],
    expectedWrites: args.step.expectedWrites, messageHash, stepIntentHash, expectedWritesHash,
    packet: reviewedTransaction.packet,
    simulation: { status: "succeeded" as const, contextSlot: 1n, unitsConsumed: 1n, logsHash: "a".repeat(64), returnDataHash: null, error: null }, warnings: [],
  };
  const review = await createReviewHash(reviewBase);
  const preparedStep = { step: args.step, transaction: reviewedTransaction, review: reviewBase, ...review };
  return signedStageReceipt(preparedStep);
}

const oldDraft = await createDraftHash({ schema: "mimir-beta-draft", version: 1, identity: common.identity });
const changedDraft = await createDraftHash({ schema: "mimir-beta-draft", version: 1,
  identity: { ...common.identity, agentUri: "https://example.com/mimir/changed.json" } });
assert.notEqual(changedDraft.draftHash, oldDraft.draftHash);
assert.match(oldDraft.canonicalDraftJson, /"agentUri":"https:\/\/example\.com\/mimir\/feed\.json"/);
const lineageStep: MimirBetaPlanStep = { ...activation, requiredSigners: [receiptPayer, addr(3)], expectedWrites: [{ address: addr(42), effect: "lamports",
  ownerAfter: null, dataLengthAfter: null, discriminatorHex: null, description: "lineage write",
  proof: { kind: "lamports", programDeltaLamports: 1n } }] };
const oldUriReceipt = await reviewedReceipt({ kind: "classic", draftHash: oldDraft.draftHash, step: lineageStep, marker: 9 });
assert.throws(() => reconcileStepReceipts({ draftHash: changedDraft.draftHash, steps: [lineageStep], receipts: [oldUriReceipt],
  observations: [], observedSlot: 1n }), code("RECEIPT_MISMATCH"));

async function proveSequentialResume(kind: "classic" | "composite", ids: readonly [MimirBetaStepId, MimirBetaStepId, MimirBetaStepId]) {
  const draftHash = (kind === "classic" ? "c" : "d").repeat(64);
  const base = ids.map((stepId, ordinal): MimirBetaPlanStep => ({ stepId, stage: "mimir-create", ordinal,
    prerequisiteStepIds: ordinal === 0 ? [] : [ids[ordinal - 1]!], requiredSigners: [receiptPayer], expectedWrites: [] }));
  const writeFor = (marker: number): MimirBetaExpectedWrite => ({ address: addr(marker), effect: "lamports", ownerAfter: null,
    dataLengthAfter: null, discriminatorHex: null, description: "exact reviewed write",
    proof: { kind: "lamports", programDeltaLamports: 1n } });
  const firstStep = { ...base[0]!, expectedWrites: [writeFor(kind === "classic" ? 40 : 50)] };
  const secondStep = { ...base[1]!, expectedWrites: [writeFor(kind === "classic" ? 41 : 51)] };
  const first = await reviewedReceipt({ kind, draftHash, step: firstStep, marker: kind === "classic" ? 4 : 5 });
  const second = await reviewedReceipt({ kind, draftHash, step: secondStep, marker: kind === "classic" ? 6 : 7 });
  const hydrate = async (receipts: readonly MimirBetaStageReceipt[]) => {
    const lineages = await Promise.all(receipts.map(authenticateMimirBetaReviewedStep));
    return base.map((step) => lineages.find((lineage) => lineage.step.stepId === step.stepId)?.step ?? step);
  };
  const observation = (receipt: MimirBetaStageReceipt) => ({ state: "finalized" as const, stepId: receipt.stepId,
    signature: receipt.signature, observedSlot: 2n, accountContextSlot: 2n, messageHash: receipt.messageHash,
    evidenceHash: "e".repeat(64), writes: receipt.reviewedStep.step.expectedWrites.map((write, index) => ({
      index, address: write.address, kind: "lamports" as const, evidenceHash: "f".repeat(64),
    })) });
  const afterOneSteps = await hydrate([first]);
  const afterOne = reconcileStepReceipts({ draftHash, steps: afterOneSteps, receipts: [first], observations: [observation(first)], observedSlot: 2n });
  assert.equal(afterOne.steps[0]!.state, "finalized");
  assert.equal(afterOne.action, "review-next-step");
  assert.equal(afterOne.nextStepId, ids[1]);
  const afterTwoSteps = await hydrate([first, second]);
  const afterTwo = reconcileStepReceipts({ draftHash, steps: afterTwoSteps, receipts: [first, second],
    observations: [observation(first), observation(second)], observedSlot: 3n });
  assert.equal(afterTwo.steps[0]!.state, "finalized");
  assert.equal(afterTwo.steps[1]!.state, "finalized");
  assert.equal(afterTwo.nextStepId, ids[2]);
  assert.equal(afterTwoSteps[0]!.expectedWrites.length, 1);
  assert.equal(afterTwoSteps[1]!.expectedWrites.length, 1);
  const changedWrite = { ...first.reviewedStep.step.expectedWrites[0]!, address: addr(99) };
  await assert.rejects(() => authenticateMimirBetaReviewedStep({ ...first, reviewedStep: { ...first.reviewedStep,
    step: { ...first.reviewedStep.step, expectedWrites: [changedWrite] } } }));
  const wrongObservation = { ...observation(first), writes: [{ index: 0, address: addr(99), kind: "lamports" as const, evidenceHash: "f".repeat(64) }] };
  assert.equal(reconcileStepReceipts({ draftHash, steps: afterOneSteps, receipts: [first], observations: [wrongObservation], observedSlot: 2n }).action, "blocked");
}

await proveSequentialResume("classic", ["classic:proposal-init", "classic:source-append:0", "classic:activate"]);

const putU16 = (data: Uint8Array, offset: number, value: number) => new DataView(data.buffer).setUint16(offset, value, true);
const putU32 = (data: Uint8Array, offset: number, value: number) => new DataView(data.buffer).setUint32(offset, value, true);
const putU64 = (data: Uint8Array, offset: number, value: bigint) => new DataView(data.buffer).setBigUint64(offset, value, true);
const putU128 = (data: Uint8Array, offset: number, value: bigint) => {
  putU64(data, offset, value); putU64(data, offset + 8, value >> 64n);
};
const proposalCreationSlot = 2n;
const proposalCreationUnixTs = 3n;
const compositeSimulationSlot = 5n;
const compositeSimulationUnixTs = 4n;
const compositeFinalizedSlot = 6n;
const compositeFinalizedBlockTime = 7n;
const atomicRing = (slot: bigint) => {
  const data = new Uint8Array(544); data.set(buildTestSourceObservationRingHeader());
  putU16(data, 10, 544); putU16(data, 50, 1); data[53] = 0; putU16(data, 54, 1); putU16(data, 56, 300); putU16(data, 58, 0); putU16(data, 60, 1);
  putU64(data, 64, slot); putU64(data, 72, slot); putU64(data, 80, 0n); putU128(data, 144, 0n); putU64(data, 160, 0n);
  putU128(data, 88, 1n); putU128(data, 112, 1n); putU128(data, 128, 1n);
  data.fill(1, 184, 216); putU128(data, 320, 1n); putU128(data, 336, 1n); putU64(data, 352, 1n); putU16(data, 360, 50);
  data[369] = 1; data.fill(0, 370, 448); putU64(data, 448, slot); putU64(data, 456, 0n);
  for (const offset of [464, 480, 496, 512, 528]) putU128(data, offset, 1n);
  return data;
};
const pointOnlyAtomicRing = (slot: bigint) => {
  const data = atomicRing(slot); new DataView(data.buffer).setUint32(12, 1, true); data[52] = 6; putU16(data, 104, 1); putU16(data, 106, 0);
  data.fill(0, 320, 352); putU16(data, 360, 0); data[368] = 2; putU16(data, 376, 1); data.fill(0, 512, 544);
  return data;
};
const extendedDammRing = (prefix: Uint8Array, slot: bigint, adapterType = 7, malformed = false) => {
  const data = new Uint8Array(784); data.set(prefix.subarray(0, 544));
  data[8] = 1; putU16(data, 10, 784); data[RING_OFFSETS.adapterType] = adapterType;
  const o = SOURCE_RING_DAMM_ONLYB_V1;
  putU16(data, o.proofKindOffset, o.proofKind); putU16(data, o.flagsOffset, o.presenceA);
  data.fill(1, o.contextHashOffset, o.contextHashOffset + 32);
  new DataView(data.buffer).setBigInt64(o.lastObservationUnixTsOffset, 4n, true);
  putU64(data, o.anchorOffset, slot); new DataView(data.buffer).setBigInt64(o.anchorOffset + 8, 4n, true);
  putU128(data, o.anchorOffset + 16, 1n << 64n); putU128(data, o.anchorOffset + 32, 0n);
  putU64(data, o.anchorOffset + 48, 0n); putU128(data, o.anchorOffset + 56, 1n);
  if (malformed) data[o.reservedOffset] = 1;
  return data;
};
const atomicSnapshot = (slot: bigint, sourceCount = 1, feedId?: Address) => buildTestSnapshotHeader((data) => {
  if (feedId) data.set(addressBytes(feedId), 16);
  data[107] = 1; data[108] = 0; data[109] = 1; putU64(data, 116, slot); putU64(data, 124, slot + 20n);
  putU64(data, 140, slot); putU64(data, 148, slot); putU64(data, 156, 0n);
  for (const offset of [164, 172, 180]) putU64(data, offset, 0n);
  data[252] = sourceCount; data[253] = sourceCount; data[254] = sourceCount; putU16(data, 255, 10_000);
  putU64(data, 294, (1n << BigInt(sourceCount)) - 1n); data[334] = 0; data[335] = 1;
});
const compositeSnapshot = (programId: Address, config: Address, configData: Uint8Array, slot: bigint, count: number) => {
  const data = new Uint8Array(720); data.set(COMPOSITE_SNAPSHOT_MAGIC); putU16(data, 10, 720);
  data.set(configData.subarray(16, 48), COMPOSITE_SNAPSHOT_OFFSETS.feedId); data.set(addressBytes(config), COMPOSITE_SNAPSHOT_OFFSETS.compositeConfig);
  putU64(data, 80, 1n); putU64(data, 88, 1n); putU64(data, 96, 1n); data[104] = 0; data[105] = 4; data[106] = 0;
  data[107] = 4; data[108] = 0; data[109] = count; data[110] = 0; putU64(data, 112, slot); putU64(data, 120, slot + 20n);
  putU64(data, 136, slot); putU64(data, 144, 0n); putU64(data, 152, 1n); putU128(data, 168, 1n);
  putU128(data, 184, 1n); putU128(data, 200, 1n); data.fill(1, 248, 312); data.set(configData.subarray(128, 160), 248); data[313] = 1;
  for (let index = 0; index < count; index += 1) { const offset = 320 + index * COMPOSITE_SNAPSHOT_COMPONENT_LEN;
    data.set(configData.subarray(224 + index * 80, 256 + index * 80), offset); putU64(data, offset + 32, 1n); putU64(data, offset + 40, slot);
    putU128(data, offset + 48, 1n); putU128(data, offset + 64, 1n); }
  return data;
};
const collateralLockData = (creationSlot = proposalCreationSlot, creationUnixTs = proposalCreationUnixTs) => {
  const data = new Uint8Array(160); data.set(utf8("MIMIRCOL"));
  putU64(data, 120, creationSlot); putU64(data, 128, creationUnixTs);
  return data;
};
const rpcValue = (account: { owner: Address; executable: boolean; lamports: bigint; data: Uint8Array } | null) => account === null ? null : ({
  owner: account.owner, executable: account.executable, lamports: account.lamports, data: [base64(account.data), "base64"],
});
const coreCollectionData = (updateAuthority: Address) => {
  const u32 = (value: number) => { const out = new Uint8Array(4); new DataView(out.buffer).setUint32(0, value, true); return out; };
  return concatBytes(Uint8Array.of(5), addressBytes(updateAuthority), u32(0), u32(0), u32(0), u32(0));
};
const coreAssetData = (owner: Address, collection: Address) => {
  const sized = (value: Uint8Array) => {
    const length = new Uint8Array(4); new DataView(length.buffer).setUint32(0, value.length, true);
    return concatBytes(length, value);
  };
  return concatBytes(Uint8Array.of(1), addressBytes(owner), Uint8Array.of(2), addressBytes(collection),
    sized(utf8("Component")), sized(new Uint8Array()), Uint8Array.of(0));
};

type OfflineNativeAccount = { address: Address; owner: Address; executable: boolean; lamports: bigint; data: Uint8Array };
type OfflineNativeConverter = { programId: Address; quoteMint: Address; feedId: Address; sourceConfig: Address;
  pool: MimirBetaEligiblePool; contextSlot: bigint; before: readonly OfflineNativeAccount[];
  after: ReadonlyMap<Address, OfflineNativeAccount> };
const nativeProjectionCapture = JSON.parse(fs.readFileSync(
  new URL("./fixtures/nativeMonoPublicProjectionCapture.json", import.meta.url), "utf8")) as {
    contextSlot: number; addresses: Address[]; accounts: Array<{ owner: Address; executable: boolean; data: [string, "base64"] }>;
  };
const offlineNativeConverter = (history: "valid" | "invalid" | "unavailable" = "valid", fresh = false): OfflineNativeConverter => {
  const contextSlot = BigInt(nativeProjectionCapture.contextSlot);
  const captured = nativeProjectionCapture.addresses.slice(0, 10).map((key, index): OfflineNativeAccount => ({
    address: key, owner: nativeProjectionCapture.accounts[index]!.owner,
    executable: nativeProjectionCapture.accounts[index]!.executable, lamports: 10n,
    data: Uint8Array.from(Buffer.from(nativeProjectionCapture.accounts[index]!.data[0], "base64")),
  }));
  const source = decodeMimirBetaLiveSource(captured[5]!.data);
  const programId = captured[5]!.owner;
  const previousSnapshot = Uint8Array.from(captured[0]!.data);
  const previousTwap = Uint8Array.from(captured[1]!.data);
  const previousRing = Uint8Array.from(captured[2]!.data);
  const staleSlot = fresh ? contextSlot - 1n : contextSlot - 200n;
  const snapshotView = new DataView(previousSnapshot.buffer, previousSnapshot.byteOffset);
  const twapView = new DataView(previousTwap.buffer, previousTwap.byteOffset);
  const previousNewestSlot = contextSlot - 1n;
  const previousRingView = new DataView(previousRing.buffer, previousRing.byteOffset);
  putU64(previousRing, RING_OFFSETS.newestSlot, previousNewestSlot);
  putU64(previousRing, RING_OFFSETS.oldestSlot,
    previousNewestSlot - previousRingView.getBigUint64(RING_OFFSETS.cumulativeSlotDelta, true));
  putU64(previousRing, RING_OFFSETS.lastActivitySlot,
    previousRingView.getBigUint64(RING_OFFSETS.lastActivitySlot, true) > previousNewestSlot
      ? previousNewestSlot : previousRingView.getBigUint64(RING_OFFSETS.lastActivitySlot, true));
  putU64(previousRing, RING_OFFSETS.completedEndSlot, previousNewestSlot);
  putU64(previousSnapshot, OFFSETS.snapshotRevision, snapshotView.getBigUint64(OFFSETS.snapshotRevision, true) - 1n);
  putU64(previousSnapshot, OFFSETS.snapshotSlot, staleSlot);
  putU64(previousSnapshot, OFFSETS.validUntilSlot, staleSlot + 150n);
  putU64(previousSnapshot, OFFSETS.spotSlot, staleSlot);
  putU64(previousSnapshot, OFFSETS.oldestSourceObservedSlot, staleSlot);
  putU64(previousSnapshot, OFFSETS.oldestSourceActivitySlot, staleSlot);
  for (const offset of [OFFSETS.twapShortEndSlot, OFFSETS.twapMediumEndSlot, OFFSETS.twapLongEndSlot]) {
    putU64(previousSnapshot, offset, staleSlot);
  }
  putU64(previousTwap, TWAP_OFFSETS.revision, twapView.getBigUint64(TWAP_OFFSETS.revision, true) - 1n);
  for (const offset of [TWAP_OFFSETS.shortEndSlot, TWAP_OFFSETS.mediumEndSlot, TWAP_OFFSETS.longEndSlot,
    TWAP_OFFSETS.sourceActivitySlotMin]) putU64(previousTwap, offset, staleSlot);
  const before = captured.map((account) => ({ ...account, data: Uint8Array.from(account.data) }));
  before[0]!.data = previousSnapshot; before[1]!.data = previousTwap; before[2]!.data = previousRing;
  if (history === "invalid") before[8]!.data[0] ^= 1;
  const poolAddress = bytesAddress(source.poolOrMarket);
  const baseVault = bytesAddress(source.baseVault);
  const quoteVault = bytesAddress(source.quoteVault);
  const observationState = captured[8]!.address;
  const ammConfig = address("D4FPEruKEHrG5TenZ2mpDGEfu1iUvTiqBxvpU8HLBvC2");
  const staticAccounts = [{ role: "base-vault" as const, address: baseVault }, { role: "quote-vault" as const, address: quoteVault },
    { role: "pool" as const, address: poolAddress }, { role: "amm-config" as const, address: ammConfig }];
  for (const binding of staticAccounts) if (!before.some((account) => account.address === binding.address)) before.push({
    address: binding.address, owner: binding.role === "base-vault" || binding.role === "quote-vault"
      ? bytesAddress(source.tokenProgram) : bytesAddress(source.programId), executable: false, lamports: 10n, data: new Uint8Array(),
  });
  const pool: MimirBetaEligiblePool = { eligibility: "eligible", family: "raydium-cpmm", programId: bytesAddress(source.programId),
    pool: poolAddress, descriptorId: "captured-cpmm", descriptorHash: "0".repeat(64),
    readPlan: {} as never,
    canonicalMint0: bytesAddress(source.baseMint), canonicalMint1: bytesAddress(source.quoteMint), canonicalPairKey: "captured-cpmm",
    direction: "quote-per-base", baseMint: bytesAddress(source.baseMint), quoteMint: bytesAddress(source.quoteMint), baseVault, quoteVault,
    minLiquidityNative: source.minLiquidityNative, minDepthTo50BpsNative: source.minDepthTo50BpsNative,
    observedSlot: contextSlot - 1n, validThroughSlot: contextSlot + 10n, evidenceHash: "1".repeat(64),
    creation: { adapterType: 2, adapterVersion: 0, bindingVariant: "direct", tokenProgramId: bytesAddress(source.tokenProgram),
      token2022Mint: null, vaultAuthority: bytesAddress(source.vaultAuthority), staticAccounts, observationState,
      operatorGroup: source.operatorGroup, liquidityOwnerGroup: source.liquidityOwnerGroup, quoteAssetGroup: source.quoteAssetGroup,
      bridgeOrWrapperGroup: source.bridgeOrWrapperGroup, oracleSourceClass: source.oracleSourceClass,
      upgradeAuthorityGroup: source.upgradeAuthorityGroup } } as unknown as MimirBetaEligiblePool;
  const after = new Map(captured.map((account) => [account.address, account]));
  for (const account of before) if (!after.has(account.address)) after.set(account.address, account);
  return { programId, quoteMint: bytesAddress(source.quoteMint), feedId: bytesAddress(source.feedId),
    sourceConfig: captured[5]!.address, pool, contextSlot,
    before: before.filter((account) => history !== "unavailable" || account.address !== observationState), after };
};

async function creationFixture(threshold: 1 | 2, signers: readonly Address[], kind: "classic" | "composite",
  thirdSigner: Address | null = addr(9), resume: Readonly<{
    classicPublication?: (feedId: Uint8Array, payer: Address) => Promise<import("../src/beta/refreshPlanner.js").MimirClassicPublicationUnit>;
    receipts?: readonly MimirBetaStageReceipt[];
    observations?: readonly import("../src/beta/review.js").ReconciliationObservation[];
    preserveDraftPoolEvidence?: boolean;
    allowCollateralFunding?: boolean;
    estimateFundingCosts?: boolean;
    collateralAccountMissing?: boolean;
    collateralAccountAddress?: Address;
    collateralBalanceRaw?: bigint;
    collateralDataLength?: number;
    collateralMintOverride?: Address;
    collateralAuthorityOverride?: Address;
    collateralTokenProgramOwner?: Address;
    revalidationCalls?: { count: number; slots?: bigint[] };
    pools?: readonly unknown[];
    slot?: bigint;
    freshEvidenceSlot?: bigint;
    freshFloorDrift?: boolean;
    action?: Readonly<{ status: number; effectiveSlot: bigint; expiresSlot: bigint }>;
    supportedAdapterMask?: bigint;
    supportedAdapterVersionMasks?: readonly number[];
    preparationCalls?: { blockhash: number; simulation: number };
    fundingPayerLamports?: bigint;
    fundingCollateralLamports?: bigint;
    fundingCostCapture?: { rentReads: number; feeMessages: string[]; blockhashCalls?: number };
    fundingCostRpc?: Readonly<{ missingFee?: true; feeValues?: readonly unknown[] }>;
    simulationWire?: { value: string | null };
    simulatedRingLength?: 544 | 784 | 785;
    simulatedRingAdapterType?: number;
    simulatedPointOnlyRing?: boolean;
    temporalMode?: "current-point";
    variant?: number | "new";
    frozenFeedId?: Address;
    malformedSimulatedRingTail?: true;
    simulationErr?: unknown;
    pointProbe?: "ok" | "err";
    simulationLogs?: readonly string[];
    activationProposalPost?: Readonly<{
      address: Address;
      account: { owner: Address; executable: boolean; lamports: bigint; data: Uint8Array };
    }>;
    successfulCompositeActivation?: true;
    configuredRecovery?: true;
    configuredRootPresent?: true;
    configuredLockBindingMismatch?: true;
    configuredStateReceipt?: MimirBetaStageReceipt;
    reconciliationRpc?: Parameters<typeof observeMimirBetaReceipt>[0]["rpc"];
    configuredCoreOwnerOverride?: Address;
    recoveryIntent?: Readonly<{ ticker?: string; identityAsset?: Address; componentQuantityX64?: bigint }>;
    compositeCreateClassicPool?: unknown;
    occupiedCompositeClassic?: true;
    compositeCreateClassicIndex?: number;
    compositeCreateClassicVariant?: number;
    compositeCreateClassicPools?: readonly unknown[];
    displayName?: string;
    componentCount?: 0 | 1 | 2 | 4 | 5;
    reverseComponents?: true;
    solConversionSourceConfig?: Address;
    componentInputCapture?: MimirBetaCompositeComponentInput[];
    existingSentinelPools?: readonly MimirBetaEligiblePool[];
    nativeConverter?: OfflineNativeConverter;
    existingAuthenticated?: true;
    existingDammRing784?: true;
    existingDammRingAddress?: Address;
    existingDammRingLamports?: bigint;
    useExistingSentinelConversion?: true;
    existingSentinelHeaderMismatch?: true;
    missingExistingDiscovery?: true;
    discoveryCalls?: { query: string; maxPools: number; maxInFlight: number };
    discoveryQueries?: string[];
    blankDiscoveryWinner?: MimirBetaEligiblePool;
    exactDiscoveryError?: unknown;
    exactDiscoverySubstitute?: (pool: MimirBetaEligiblePool) => MimirBetaEligiblePool;
    useCanonicalSolConversion?: true;
    nativeDeepConversion?: true;
    staleNativeDeepConversion?: true;
    mixedConversion?: true;
    sentinelOrdinary?: true;
    stagedPrefixInvalid?: "malformed" | "future";
    stagedReadinessInvalid?: "malformed" | "future" | "binding";
    finalizedClassicOwnerOverride?: Address;
    existingReadySlot?: bigint;
    maxComponentSnapshotAgeSlots?: number;
    useFreshClassicConversion?: true;
    existingAtomicStale?: true;
    solQuotedComponent?: true;
    occupiedProposalAddress?: Address;
    assignedTickerConfig?: Address;
    ticker?: string;
    oneCharAllowanceRemaining?: bigint;
    simulationAccountOverrides?: ReadonlyMap<Address, { owner: Address; executable: boolean; lamports: bigint; data: Uint8Array }>;
    feeTreasuryPostLamports?: bigint;
    feeVaultPostLamports?: bigint;
    simulationCapture?: { addresses: Address[]; accounts: Array<{ owner: Address; executable: boolean; lamports: bigint; data: Uint8Array } | null> };
    creationBoundary?: Readonly<{
      source: "clmm-v1" | "pumpswap-v1" | "classic";
      token2022Side: "base" | "quote";
      token2022Owner?: Address;
      otherMintOwner?: Address;
      registryVersionMask?: number;
      malformedTlv?: true;
    }>;
  }> = {}) {
  const creator = addr(1); const asset = addr(3); const mimirProgramId = resume.nativeConverter?.programId ?? addr(10);
  const rootQuoteMint = resume.nativeConverter?.quoteMint ?? common.quoteMint;
  const tokenProgramId = resume.creationBoundary ? MIMIR_BETA_SPL_TOKEN_PROGRAM_ID : addr(14);
  const deployment = { cluster: "localnet" as const, mimirProgramId, agentRegistryProgramId: addr(11),
    mplCoreProgramId: MIMIR_BETA_MPL_CORE_PROGRAM_ID, systemProgramId: MIMIR_BETA_SYSTEM_PROGRAM_ID,
    physicalCollection: addr(12), collectionPointer: "c1:bafkreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    tokenProgramId };
  const pdas = await deriveMimirBetaCanonicalPdas(mimirProgramId);
  const [tickerPda, tickerBump] = await deriveMimirBetaTickerPda(mimirProgramId, resume.ticker ?? common.ticker);
  const registry = new Uint8Array(128); registry.set(utf8("MIMIRREG")); putU16(registry, 10, 128);
  registry.set(addressBytes(addr(40)), 16); putU64(registry, 80, resume.supportedAdapterMask ?? 0xdfn);
  resume.supportedAdapterVersionMasks?.forEach((versions, adapter) => putU16(registry, 106 + adapter * 2, versions));
  if (resume.creationBoundary?.source === "clmm-v1") putU16(registry, 108, resume.creationBoundary.registryVersionMask ?? 3);
  if (resume.creationBoundary?.source === "pumpswap-v1") putU16(registry, 106 + 6 * 2, resume.creationBoundary.registryVersionMask ?? 3);
  putU16(registry, 88, 1); putU64(registry, 96, 1n); registry[105] = pdas.registry[1];
  const collateralMint = addr(42); const admin = new Uint8Array(192); admin.set(utf8("MIMIRCFG")); putU16(admin, 10, 192);
  putU16(admin, 8, 1); putU16(admin, 14, 8_000);
  admin[12] = 1; admin[13] = pdas.admin[1]; admin.set(addressBytes(addr(43)), 16); admin.set(addressBytes(collateralMint), 48);
  putU64(admin, 80, 5n); admin[88] = 1; putU64(admin, 96, 1_000n);
  admin.set(addressBytes(addr(44)), 120); putU64(admin, 152, 1n); admin.set(addressBytes(addr(45)), 160);
  const mint = () => { const data = new Uint8Array(82); putU64(data, 36, 1_000n); data[44] = 6; data[45] = 1; return data; };
  const token2022Mint = () => {
    if (resume.creationBoundary?.source === "pumpswap-v1") {
      const mintAddress = addr(resume.creationBoundary.token2022Side === "base" ? 6 : 2);
      const metadata = new Uint8Array(166); metadata.set(addressBytes(mintAddress), 32);
      const fields = ["Mimir metadata token", "MIMIR", "u".repeat(61)]; let offset = 64;
      for (const field of fields) { const bytes = new TextEncoder().encode(field); new DataView(metadata.buffer).setUint32(offset, bytes.length, true); offset += 4; metadata.set(bytes, offset); offset += bytes.length; }
      new DataView(metadata.buffer).setUint32(offset, 0, true);
      const data = new Uint8Array(404); putU64(data, 36, 1_000n); data[44] = 6; data[45] = 1; data[165] = 1;
      putU16(data, 166, 18); putU16(data, 168, 64); data.set(addressBytes(mintAddress), 202);
      putU16(data, 234, 19); putU16(data, 236, metadata.length); data.set(metadata, 238);
      return data;
    }
    const data = new Uint8Array(resume.creationBoundary?.malformedTlv ? 170 : 166);
    putU64(data, 36, 1_000n); data[44] = 6; data[45] = 1; data[165] = 1;
    if (resume.creationBoundary?.malformedTlv) { putU16(data, 166, 0xffff); putU16(data, 168, 0); }
    return data;
  };
  const vault = (mintAddress: Address, authority: Address) => {
    const data = new Uint8Array(165); data.set(addressBytes(mintAddress), 0); data.set(addressBytes(authority), 32);
    data[108] = 1; return data;
  };
  const collateralTokenAccount = resume.collateralAccountAddress ?? (resume.allowCollateralFunding
    ? await deriveAssociatedTokenAddress(creator, tokenProgramId, collateralMint) : addr(4));
  const collateral = new Uint8Array(resume.collateralDataLength ?? 165);
  collateral.set(addressBytes(resume.collateralMintOverride ?? collateralMint), 0);
  collateral.set(addressBytes(resume.collateralAuthorityOverride ?? creator), 32);
  if (collateral.length >= 72) putU64(collateral, 64, resume.collateralBalanceRaw ?? 10n);
  if (collateral.length > 108) collateral[108] = 1;
  const accounts = new Map<Address, { owner: Address; executable: boolean; lamports: bigint; data: Uint8Array }>();
  const add = (address: Address, owner: Address, data = new Uint8Array(), executable = false) =>
    accounts.set(address, { owner, executable, lamports: 10n, data });
  const finalizedClassicAssets = new Set<Address>();
  add(pdas.registry[0], mimirProgramId, registry); add(pdas.admin[0], mimirProgramId, admin);
  for (const program of [mimirProgramId, tokenProgramId, MIMIR_BETA_SYSTEM_PROGRAM_ID]) add(program, addr(46), new Uint8Array(), true);
  const boundary = resume.creationBoundary;
  const token2022Address = boundary?.token2022Side === "base" ? addr(6) : addr(2);
  const otherMintAddress = boundary?.token2022Side === "base" ? addr(2) : addr(6);
  add(creator, MIMIR_BETA_SYSTEM_PROGRAM_ID);
  if (resume.fundingPayerLamports !== undefined) accounts.get(creator)!.lamports = resume.fundingPayerLamports;
  if (boundary) {
    add(token2022Address, boundary.token2022Owner ?? MIMIR_BETA_TOKEN_2022_PROGRAM_ID, token2022Mint());
    add(otherMintAddress, boundary.otherMintOwner ?? tokenProgramId, mint());
  } else {
    add(addr(2), tokenProgramId, mint()); add(addr(6), tokenProgramId, mint());
    add(rootQuoteMint, tokenProgramId, mint());
  }
  add(deployment.physicalCollection, deployment.mplCoreProgramId, Uint8Array.from(coreCollectionData(deployment.agentRegistryProgramId)));
  add(addr(44), MIMIR_BETA_SYSTEM_PROGRAM_ID);
  add(collateralMint, tokenProgramId, mint());
  const [oneCharAllowance, oneCharAllowanceBump] = await deriveMimirOneCharAllowancePda(mimirProgramId, creator);
  if (resume.oneCharAllowanceRemaining !== undefined) {
    add(oneCharAllowance, mimirProgramId, oneCharAllowanceData(oneCharAllowanceBump, resume.oneCharAllowanceRemaining, 1n));
  }
  if (!resume.collateralAccountMissing) {
    add(collateralTokenAccount, resume.collateralTokenProgramOwner ?? tokenProgramId, collateral);
  }
  if (resume.fundingCollateralLamports !== undefined) {
    const collateralAccount = accounts.get(collateralTokenAccount);
    if (collateralAccount) collateralAccount.lamports = resume.fundingCollateralLamports;
  }
  for (let byte = 30; byte <= 39; byte += 1) add(addr(byte), addr(47), Uint8Array.of(byte));
  for (const candidate of [...(resume.pools ?? []), ...(resume.existingSentinelPools ?? []),
    ...(resume.compositeCreateClassicPool ? [resume.compositeCreateClassicPool] : []),
    ...(resume.compositeCreateClassicPools ?? [])] as readonly MimirBetaEligiblePool[]) {
    if (!accounts.has(candidate.baseMint)) add(candidate.baseMint, tokenProgramId, mint());
    if (!accounts.has(candidate.quoteMint)) add(candidate.quoteMint, tokenProgramId, mint());
    for (const binding of candidate.creation.staticAccounts) {
      if (!accounts.has(binding.address)) add(binding.address, candidate.programId,
        binding.role === "pool" && candidate.creation.adapterType === 3 ? new Uint8Array(904) : Uint8Array.of(1),
        binding.role === "market-program");
    }
    for (const dynamicAddress of candidate.readPlan.allAddresses ?? []) {
      if (!accounts.has(dynamicAddress)) add(dynamicAddress, candidate.programId, Uint8Array.of(1));
    }
    if (candidate.creation.adapterType !== 2 || !candidate.creation.observationState) continue;
    const observation = new Uint8Array(4_075);
    observation.set(Uint8Array.of(122, 174, 197, 53, 129, 9, 165, 132)); observation[8] = 1;
    observation.set(addressBytes(candidate.pool), 11);
    add(candidate.creation.observationState, candidate.programId, observation);
  }
  const postCreated = (address: Address) => {
    if (kind === "classic") {
      const sourceCount = resume.pools?.length ?? 1;
      const data = new Uint8Array(608 + sourceCount * 392); putU16(data, 8, 1); putU16(data, 10, 608); putU64(data, 408, 5n);
      data.fill(1, 464, 496); putU64(data, 512, 1n); putU64(data, 520, 1n); putU64(data, 528, 1n);
      putU64(data, 536, 1n); data.fill(42, 544, 576); data.fill(44, 576, 608);
      return { owner: mimirProgramId, executable: false, lamports: 1n, data };
    }
    const data = new Uint8Array(656); putU16(data, 8, 1); putU16(data, 10, 656); data.fill(3, 624, 656);
    return { owner: mimirProgramId, executable: false, lamports: 1n, data };
  };
  const pending = (value: unknown) => ({ send: async () => value });
  const resumedAccount = (address: Address) => {
    const value = postCreated(address); const data = value.data.slice(); data[data.length - 1] ^= 1;
    return { ...value, data };
  };
  const configuredReceipt = resume.configuredStateReceipt ?? resume.receipts?.find(({ stepId }) => stepId === "composite:configure");
  const configuredTag81 = configuredReceipt?.reviewedStep.review.instructions.map((instruction) => fromBase64(instruction.dataBase64))
    .find((data) => data[0] === 81);
  const configuredCompositeData = configuredTag81 ? Uint8Array.from(configuredTag81.subarray(1, 657)) : null;
  const configuredFeedId = configuredCompositeData ? bytesAddress(configuredCompositeData.subarray(16, 48)) : null;
  const configuredFeed = configuredReceipt?.reviewedStep.review.feed ?? null;
  const configuredAuthority = configuredReceipt?.reviewedStep.review.authority ?? creator;
  const [configuredIdentityRoot, configuredRootBump] = await identityAdapter.deriveRootConfig();
  const [configuredIdentityRegistry, configuredRegistryBump] = await identityAdapter.deriveRegistryConfig();
  const [configuredIdentityAgent, configuredAgentBump] = await identityAdapter.deriveAgentAccount(asset);
  const configuredFeeVaultPda = configuredFeedId ? await deriveMimirBetaPda({ programId: mimirProgramId,
    seed: "feed_fee_vault", values: [addressBytes(configuredFeedId)] }) : null;
  const configuredLockPda = configuredFeedId ? await deriveMimirBetaPda({ programId: mimirProgramId,
    seed: "feed_collateral_lock", values: [addressBytes(configuredFeedId)] }) : null;
  const configuredSnapshotPda = configuredFeedId ? await deriveMimirBetaPda({ programId: mimirProgramId,
    seed: "composite_snapshot", values: [addressBytes(configuredFeedId)] }) : null;
  const configuredLockData = (slot = resume.slot ?? compositeSimulationSlot) => {
    const data = new Uint8Array(FEED_COLLATERAL_LOCK_HEADER_LEN);
    const offsets = FEED_COLLATERAL_LOCK_OFFSETS;
    data.set(FEED_COLLATERAL_LOCK_MAGIC, offsets.magic); putU16(data, offsets.version, VERSION_V0);
    putU16(data, offsets.headerLen, FEED_COLLATERAL_LOCK_HEADER_LEN);
    data.set(addressBytes(configuredFeedId!), offsets.feedId); data.set(addressBytes(configuredAuthority), offsets.creator);
    data.set(addressBytes(collateralMint), offsets.collateralMint); putU64(data, offsets.lockedAmountRaw, 1n);
    putU64(data, offsets.createdSlot, slot);
    new DataView(data.buffer).setBigInt64(offsets.createdUnixTs, compositeSimulationUnixTs, true);
    putU64(data, offsets.adminConfigRevisionAtCreation,
      new DataView(configuredCompositeData!.buffer, configuredCompositeData!.byteOffset, configuredCompositeData!.byteLength)
        .getBigUint64(176, true));
    data[offsets.status] = FeedCollateralLockStatus.Locked; data[offsets.bump] = configuredLockPda![1];
    if (resume.configuredLockBindingMismatch) data[offsets.feedId]! ^= 1;
    return data;
  };
  const configuredAccountData = (address: Address) => {
    if (!resume.configuredRecovery || !configuredReceipt || !configuredCompositeData || !configuredFeedId) return null;
    const account = (owner: Address, data: Uint8Array, lamports = 1n) => ({ owner, executable: false, lamports, data });
    if (resume.configuredRootPresent && configuredSnapshotPda && address === configuredSnapshotPda[0]) {
      const index = resume.simulationCapture?.addresses.indexOf(address) ?? -1;
      const simulated = index < 0 ? null : resume.simulationCapture!.accounts[index] ?? null;
      return account(mimirProgramId, simulated?.data ?? compositeSnapshot(mimirProgramId, configuredFeed!, configuredCompositeData,
        resume.slot ?? compositeSimulationSlot, resume.componentCount ?? 5), simulated?.lamports ?? 720n);
    }
    if (address === configuredIdentityRoot) {
      const data = new Uint8Array(73); data.set([42,216,8,82,19,209,223,246]);
      data.set(addressBytes(deployment.physicalCollection), 8); data.set(addressBytes(addr(40)), 40); data[72] = configuredRootBump;
      return account(deployment.agentRegistryProgramId, data);
    }
    if (address === configuredIdentityRegistry) {
      const data = new Uint8Array(73); data.set([23,118,10,246,173,231,243,156]);
      data.set(addressBytes(deployment.physicalCollection), 8); data.set(addressBytes(addr(40)), 40); data[72] = configuredRegistryBump;
      return account(deployment.agentRegistryProgramId, data);
    }
    if (address === configuredIdentityAgent) {
      const data = new Uint8Array(748); data.set([241,119,69,140,233,9,112,50]);
      data.set(addressBytes(deployment.physicalCollection), 8); data.set(addressBytes(configuredAuthority), 40);
      data.set(addressBytes(configuredAuthority), 72); data.set(addressBytes(asset), 104); data[136] = configuredAgentBump;
      let cursor = 138; data[cursor++] = 0; cursor += 120; data[cursor++] = 0; data[cursor++] = 0; data[cursor++] = 1;
      const writeString = (value: string) => { const bytes = utf8(value); putU32(data, cursor, bytes.length); cursor += 4;
        data.set(bytes, cursor); cursor += bytes.length; };
      writeString(common.identity.agentUri); writeString("Mimir Feed"); writeString(deployment.collectionPointer);
      return account(deployment.agentRegistryProgramId, data);
    }
    if (address === displayNameMetadata) return account(deployment.agentRegistryProgramId, displayNameData());
    if (address === asset) return account(deployment.mplCoreProgramId,
      Uint8Array.from(coreAssetData(resume.configuredCoreOwnerOverride ?? configuredAuthority, deployment.physicalCollection)));
    if (address === deployment.physicalCollection) {
      const sized = (value: Uint8Array) => { const length = new Uint8Array(4); putU32(length, 0, value.length); return concatBytes(length, value); };
      return account(deployment.mplCoreProgramId, concatBytes(Uint8Array.of(5), addressBytes(configuredIdentityRegistry),
        sized(utf8("Collection")), sized(utf8("https://example.com/collection")), new Uint8Array(8)));
    }
    if (address === configuredFeed) return account(mimirProgramId, configuredCompositeData);
    if (configuredFeeVaultPda && address === configuredFeeVaultPda[0]) {
      const data = new Uint8Array(160); data.set(utf8("MIMIRFEE")); putU16(data, 8, 1); putU16(data, 10, 160);
      data.set(addressBytes(configuredFeedId), 16); data.set(addressBytes(configuredFeed!), 48);
      data.set(addressBytes(asset), 80); data[152] = 1; data[153] = configuredFeeVaultPda[1];
      return account(mimirProgramId, data, 801n);
    }
    if (address === tickerPda) {
      const data = new Uint8Array(43); data.set(utf8("MIMIRTIK")); data[8] = 1; data[9] = 2;
      data[10] = tickerBump; data.set(addressBytes(configuredFeed!), 11); return account(mimirProgramId, data);
    }
    if (configuredLockPda && address === configuredLockPda[0]) {
      return account(mimirProgramId, configuredLockData());
    }
    return null;
  };
  const configuredAccount = (address: Address) => {
    const configured = configuredAccountData(address);
    if (configured) return configured;
    if (resume.configuredRecovery) return null;
    const write = configuredReceipt?.reviewedStep.step.expectedWrites.find((candidate) => candidate.address === address &&
      candidate.proof.kind === "account");
    if (!write || write.proof.kind !== "account" || !write.proof.after.exists) return null;
    const tag81 = configuredTag81;
    const data = write.description.includes("composite feed") && tag81 ? Uint8Array.from(tag81.subarray(1, 657))
      : write.description.includes("collateral lock") ? collateralLockData(compositeSimulationSlot, compositeSimulationUnixTs)
      : new Uint8Array(write.proof.after.data.length);
    return { owner: write.proof.after.owner, executable: false, lamports: write.proof.after.lamports, data };
  };
  const preparingActivation = kind === "classic" && resume.receipts?.length === 2;
  const [displayNameMetadata, displayNameBump] = await identityAdapter.deriveDisplayNameMetadata(asset);
  const displayNameData = () => {
    const data = new Uint8Array(332); data.set([48,145,12,249,176,141,197,187]); data.set(addressBytes(asset), 8);
    data[40] = 1; data[41] = displayNameBump; let cursor = 42;
    for (const value of ["mimir.display_name.v1", resume.displayName ?? common.displayName]) {
      const bytes = utf8(value); new DataView(data.buffer).setUint32(cursor, bytes.length, true); cursor += 4; data.set(bytes, cursor); cursor += bytes.length;
    }
    return data;
  };
  const tickerClaimData = (config: Address) => {
    const data = new Uint8Array(43); data.set(utf8("MIMIRTIK")); data[8] = 1; data[9] = 2; data[10] = tickerBump;
    data.set(addressBytes(config), 11); return data;
  };
  if (resume.assignedTickerConfig) add(tickerPda, mimirProgramId, tickerClaimData(resume.assignedTickerConfig));
  const activationPost = (address: Address, index: number, compositeConfig: Uint8Array | null, addresses: readonly Address[]) => {
    if (index === 0) {
      const data = new Uint8Array(748);
      data.set(Uint8Array.of(241, 119, 69, 140, 233, 9, 112, 50));
      data.set(addressBytes(deployment.physicalCollection), 8); data.set(addressBytes(creator), 40);
      data.set(addressBytes(addresses[1]!), 104);
      return { owner: deployment.agentRegistryProgramId, executable: false, lamports: 1n, data };
    }
    if (index === 1 || index === 2) {
      return { owner: deployment.mplCoreProgramId, executable: false, lamports: index === 1 ? 1n : 10n,
        data: index === 2 ? Uint8Array.from(coreCollectionData(deployment.agentRegistryProgramId)) : new Uint8Array(33).fill(index + 1) };
    }
    if (kind === "composite") {
      if (address === addr(44)) return { owner: MIMIR_BETA_SYSTEM_PROGRAM_ID, executable: false,
        lamports: resume.feeTreasuryPostLamports ?? 210n, data: new Uint8Array() };
      if (index === 3) {
        return { owner: deployment.agentRegistryProgramId, executable: false, lamports: 1n, data: displayNameData() };
      }
      if (index === 4) {
        assert.ok(compositeConfig);
        return { owner: mimirProgramId, executable: false, lamports: 1n, data: compositeConfig };
      }
      if (index === 5 || index === 6) {
        return { owner: mimirProgramId, executable: false, lamports: index === 5 ? 801n : 1n,
          data: index === 6 ? collateralLockData(resume.slot ?? compositeSimulationSlot, compositeSimulationUnixTs) : new Uint8Array(160) };
      }
      if (index === 7) return { owner: mimirProgramId, executable: false, lamports: 720n,
        data: compositeSnapshot(mimirProgramId, addresses[4]!, compositeConfig!, resume.slot ?? compositeSimulationSlot, resume.componentCount ?? 5) };
      if (index === 8) return { owner: mimirProgramId, executable: false, lamports: 1n, data: tickerClaimData(addresses[4]!) };
      if (address === addr(45)) return { ...accounts.get(address)!, lamports: 210n };
      return accounts.get(address) ?? null;
    }
    if (index === 3) return resume.activationProposalPost!.account;
    const lengths = [352, 320, 640, 512, 160, 384, 544] as const;
    const length = lengths[index - 4];
    if (length !== undefined) {
      const data = new Uint8Array(length);
      if (index === 4) {
        data.set(utf8("MIMIRCFG")); putU16(data, 8, 1); putU16(data, 10, 352);
        new DataView(data.buffer).setUint32(12, 1, true); data.set([5, 77, 73, 77, 73, 82, 0], 313);
        data.set(addressBytes(address), 16); data.set(addressBytes(addr(6)), 48);
        data.set(addressBytes(addr(2)), 80); data.set(addressBytes(addresses[1]!), 320);
      }
      if (index === 7) data.set(atomicSnapshot(resume.slot ?? compositeSimulationSlot, resume.pools?.length ?? 1));
      if (index === 8) data.set(collateralLockData());
      if (index === 10) data.set(atomicRing(resume.slot ?? compositeSimulationSlot));
      return { owner: mimirProgramId, executable: false, lamports: 1n, data };
    }
    return accounts.get(address) ?? null;
  };
  const fusedClassicPost = (address: Address, index: number, addresses: readonly Address[]) => {
    if (resume.oneCharAllowanceRemaining !== undefined) {
      if (address === oneCharAllowance) return { owner: mimirProgramId, executable: false, lamports: 1n,
        data: oneCharAllowanceData(oneCharAllowanceBump, resume.oneCharAllowanceRemaining - 1n, 2n) };
      if (index > 3) index += 1;
    }
    if (index < 3) return activationPost(address, index, null, addresses);
    if (index === 3 || index === 4) {
      const account = accounts.get(address); if (!account) return null;
      const data = account.data.slice(); putU64(data, index === 3 ? 64 : 36, index === 3 ? 9n : 999n);
      return { ...account, data };
    }
    const lengths = [352, 320, 640, 512, 160, 43, 384, resume.simulatedRingLength ?? 544] as const;
    const length = lengths[index - 5];
    if (length !== undefined) {
      const data = new Uint8Array(length);
      if (index === 5) {
        data.set(utf8("MIMIRCFG")); putU16(data, 8, 1); putU16(data, 10, 352);
        new DataView(data.buffer).setUint32(12, 1, true); data.set([5, 77, 73, 77, 73, 82, 0], 313);
        data.set(addressBytes(address), 16); data.set(addressBytes(addr(6)), 48);
        data.set(addressBytes(addr(2)), 80); data.set(addressBytes(asset), 320);
      }
      if (index === 9) data.set(collateralLockData(resume.slot ?? compositeSimulationSlot, compositeSimulationUnixTs));
      if (index === 10) data.set(tickerClaimData(addresses[5]!));
      if (index === 8) data.set(atomicSnapshot(resume.slot ?? compositeSimulationSlot, resume.pools?.length ?? 1));
      if (index === 12) {
        const slot = resume.slot ?? compositeSimulationSlot;
        if (resume.simulatedRingLength === 784) data.set(extendedDammRing(atomicRing(slot), slot,
          resume.simulatedRingAdapterType ?? 7, resume.malformedSimulatedRingTail));
        else if (resume.simulatedRingLength === 785) {
          const ring = atomicRing(slot); ring[8] = 1; putU16(ring, 10, 785); data.set(ring);
        } else data.set(resume.simulatedPointOnlyRing ? pointOnlyAtomicRing(slot) : atomicRing(slot));
      }
      return { owner: mimirProgramId, executable: false, lamports: 1n, data };
    }
    return accounts.get(address) ?? null;
  };
  const fundingCostRpc = resume.fundingCostRpc;
  const rpc = {
    getMultipleAccounts: (addresses: readonly Address[], config: { commitment: string }) => (rpcEvents.push({ method: "getMultipleAccounts", commitment: config.commitment }), pending({ context: { slot: Number(resume.slot ?? 5n) },
      value: addresses.map((address) => rpcValue(resume.collateralAccountMissing && address === collateralTokenAccount ? null :
        (resume.configuredRecovery ? configuredAccount(address) ?? accounts.get(address) : accounts.get(address) ?? configuredAccount(address)) ??
        (address === resume.occupiedProposalAddress ? { owner: mimirProgramId, executable: false, lamports: 1n, data: new Uint8Array(1000) } :
        (preparingActivation && address === resume.activationProposalPost?.address ? resumedAccount(address) :
          kind === "classic" && resume.receipts?.length && !preparingActivation && address !== tickerPda ? resumedAccount(address) : null)))) })),
    getAccountInfo: (address: Address) => address === MIMIR_RENT_SYSVAR ? (resume.fundingCostCapture && (resume.fundingCostCapture.rentReads += 1),
      pending({ context: { slot: Number(resume.slot ?? 5n) }, value: rpcValue({ owner: addr(0), executable: false, lamports: 1n, data: testRentSysvar }) }))
      : pending({ context: { slot: Number(resume.slot ?? 5n) },
      value: rpcValue(resume.collateralAccountMissing && address === collateralTokenAccount ? null :
        (resume.configuredRecovery ? configuredAccount(address) ?? accounts.get(address) : accounts.get(address) ?? configuredAccount(address)) ??
        (kind === "classic" && resume.receipts?.length && address !== tickerPda ? resumedAccount(address) : null)) }),
    getLatestBlockhash: (config: { commitment: string }) => {
      rpcEvents.push({ method: "getLatestBlockhash", commitment: config.commitment });
      if (resume.preparationCalls) resume.preparationCalls.blockhash += 1;
      if (resume.fundingCostCapture) resume.fundingCostCapture.blockhashCalls = (resume.fundingCostCapture.blockhashCalls ?? 0) + 1;
      return pending({ value: { blockhash: "11111111111111111111111111111111", lastValidBlockHeight: 99 } });
    },
    simulateTransaction: (wire: string, config: { commitment: string; accounts: { addresses: readonly Address[] } }) => {
      rpcEvents.push({ method: "simulateTransaction", commitment: config.commitment });
      if (!config.accounts) return pending({ context: { slot: Number(resume.slot ?? 5n) },
        value: { err: resume.pointProbe === "ok" ? null : { InstructionError: [6, { Custom: 15 }] }, logs: [] } });
      if (config.commitment !== "confirmed") return pending({ context: { slot: Number(resume.slot ?? 5n) }, value: { err: "BlockhashNotFound", logs: [], accounts: null } });
      if (resume.preparationCalls) resume.preparationCalls.simulation += 1;
      const decoded = kind === "composite" ? decodeMimirInstructions(wire, mimirProgramId) : [];
      const nativeProofSimulation = !!resume.nativeConverter && decoded.some(({ data }) => data[0] === 60) &&
        !decoded.some(({ data }) => data[0] === 65 || data[0] === 81);
      if (resume.simulationWire && !nativeProofSimulation) {
        resume.simulationWire.value = wire; throw new Error("captured activation simulation");
      }
      const tag81 = decoded.find(({ data }) => data[0] === 81);
      const tag65 = decoded.find(({ data }) => data[0] === 65);
      const configuredTag81 = tag81 ?? [ ...(resume.configuredStateReceipt ? [resume.configuredStateReceipt] : []), ...(resume.receipts ?? []) ]
        .flatMap((receipt) => receipt.reviewedStep.review.instructions)
        .map((instruction) => ({ data: fromBase64(instruction.dataBase64) })).find(({ data }) => data[0] === 81);
      const compositeConfig = resume.successfulCompositeActivation && configuredTag81
        ? Uint8Array.from(configuredTag81.data.subarray(1, 657))
        : null;
      const roleIndex = (address: Address) => {
        if (!tag81) return -1;
        const sourceCount = (resume.componentCount ?? 5) + (solConversionSourceConfig ? 1 : 0);
        const roles = new Map<Address, number>([
          [displayNameMetadata, 3],
          [tag81.accounts[3]!, 4], [tag81.accounts[5]!, 5], [tag81.accounts[7 + sourceCount]!, 6],
          [tag81.accounts[8 + sourceCount]!, 9], [tag81.accounts[9 + sourceCount]!, 10],
          [tag81.accounts[11 + sourceCount]!, 8], [tag81.accounts[12 + sourceCount]!, 0],
          [tag81.accounts[14 + sourceCount]!, 2], [tag81.accounts[15 + sourceCount]!, 1],
        ]);
        return roles.get(address) ?? -1;
      };
      const compositePost = (address: Address, index: number) => {
        const nativePost = decoded.some(({ data }) => data[0] === 60) ? resume.nativeConverter?.after.get(address) : undefined;
        if (nativePost) return nativePost;
        const refresh = decoded.find(({ data, accounts: instructionAccounts }) => data[0] === 77 && instructionAccounts[1] === address);
        if (refresh) {
          const pre = accounts.get(address)!; const slot = resume.slot ?? compositeSimulationSlot;
          const data = pre.data.length === 784 ? extendedDammRing(atomicRing(slot), slot) : atomicRing(slot);
          data.set(pre.data.subarray(RING_OFFSETS.feedId, RING_OFFSETS.feedId + 32), RING_OFFSETS.feedId);
          data[RING_OFFSETS.sourceIndex] = pre.data[RING_OFFSETS.sourceIndex]!;
          data[RING_OFFSETS.adapterType] = pre.data[RING_OFFSETS.adapterType]!;
          data.set(pre.data.subarray(RING_OFFSETS.sourceConfigRevision, RING_OFFSETS.lastObservationHash), RING_OFFSETS.sourceConfigRevision);
          data.set(pre.data.subarray(RING_OFFSETS.sourceConfig, RING_OFFSETS.bump + 1), RING_OFFSETS.sourceConfig);
          putU16(data, RING_OFFSETS.sourceWeightBps, new DataView(pre.data.buffer, pre.data.byteOffset).getUint16(RING_OFFSETS.sourceWeightBps, true));
          putU16(data, RING_OFFSETS.routeCorrelationGroup, new DataView(pre.data.buffer, pre.data.byteOffset).getUint16(RING_OFFSETS.routeCorrelationGroup, true));
          return { ...pre, data };
        }
        const snapshot = decoded.find(({ data, accounts: instructionAccounts }) => data[0] === 82 && instructionAccounts[0] === address);
        if (snapshot) {
          const pre = accounts.get(address)!; const count = snapshot.data[51]!;
          const data = Uint8Array.from(atomicSnapshot(resume.slot ?? compositeSimulationSlot, count,
            bytesAddress(snapshot.data.subarray(1, 33))));
          data.set(addressBytes(snapshot.accounts[1]!), OFFSETS.feedConfig); data.set(pre.data.subarray(80, 96), 80);
          putU64(data, OFFSETS.snapshotRevision, new DataView(snapshot.data.buffer, snapshot.data.byteOffset).getBigUint64(43, true));
          return { ...pre, data };
        }
        if (tag65?.accounts[1] === address) {
          const configAddress = tag65.accounts[2]!;
          return { owner: mimirProgramId, executable: false, lamports: 720n,
            data: compositeSnapshot(mimirProgramId, configAddress, compositeConfig!, resume.slot ?? compositeSimulationSlot,
              resume.componentCount ?? 5) };
        }
        if (!tag81) {
          const prior = configuredAccount(address);
          const description = configuredReceipt?.reviewedStep.step.expectedWrites.find((write) => write.address === address)?.description;
          if (prior && description?.includes("fee vault")) return { ...prior,
            lamports: resume.feeVaultPostLamports ?? prior.lamports + 800n };
          if (address === addr(44)) return { ...accounts.get(address)!, lamports: resume.feeTreasuryPostLamports ?? 210n };
          return accounts.get(address) ?? prior ?? null;
        }
        const sourceCount = (resume.componentCount ?? 5) + (solConversionSourceConfig ? 1 : 0);
        const componentCount = resume.componentCount ?? 5;
        const treasuryIndex = 16 + sourceCount;
        const ownerCredit = Array.from({ length: componentCount }, (_, component) =>
          tag81!.accounts[treasuryIndex + 1 + component * 3 + 2] === address ? 8_000_000n : 0n)
          .reduce<bigint>((sum, value) => sum + value, 0n);
        const refreshCredit = decoded.some(({ data }) => data[0] === 77)
          ? resume.feeTreasuryPostLamports === undefined ? 200n :
            resume.feeTreasuryPostLamports - (accounts.get(address)?.lamports ?? 10n) : 0n;
        const treasuryCredit = tag81.accounts[treasuryIndex] === address
          ? 7_000_000n * BigInt(componentCount) + 10_000_000n +
            (decoded.some(({ data }) => data[0] === 77) ? refreshCredit : 0n) : 0n;
        if (ownerCredit || treasuryCredit) {
          const prior = accounts.get(address);
          if (!prior) return { owner: MIMIR_BETA_SYSTEM_PROGRAM_ID, executable: false,
            lamports: ownerCredit + treasuryCredit, data: new Uint8Array() };
          return { ...prior, lamports: prior.lamports + ownerCredit + treasuryCredit };
        }
        const role = roleIndex(address);
        if (role >= 0) {
          const roleAddresses = [...config.accounts.addresses]; roleAddresses[4] = tag81!.accounts[3]!;
          return activationPost(address, role, compositeConfig, roleAddresses);
        }
        return activationPost(address, index, compositeConfig, config.accounts.addresses);
      };
      const simulatedAccounts = config.accounts.addresses.map((address, index) => {
        const nativePost = nativeProofSimulation ? resume.nativeConverter?.after.get(address) : undefined;
        return resume.simulationAccountOverrides?.get(address) ?? nativePost ??
            (finalizedClassicAssets.has(address) ? accounts.get(address)! :
              ((kind === "classic" && (resume.pools?.length ?? 1) === 1 && !resume.receipts?.length) ||
                (kind === "composite" && !!(resume.compositeCreateClassicPool || resume.compositeCreateClassicPools) && !tag81 &&
                  decoded.some(({ data }) => data[0] === 80))
                ? fusedClassicPost(address, index, config.accounts.addresses) :
              resume.successfulCompositeActivation ? compositePost(address, index) :
              resume.activationProposalPost ? activationPost(address, index, compositeConfig, config.accounts.addresses) : accounts.get(address) ??
              (index === 0 ? postCreated(address) : null)));
      });
      if (resume.simulationCapture) {
        resume.simulationCapture.addresses = [...config.accounts.addresses];
        resume.simulationCapture.accounts = simulatedAccounts;
      }
      if (resume.simulationErr) return pending({ context: { slot: Number(resume.slot ?? 5n) }, value: { err: resume.simulationErr,
        logs: resume.simulationLogs ?? [`Program ${mimirProgramId} invoke [1]`, `Program ${mimirProgramId} failed: custom program error: 0x${
          ((resume.simulationErr as { InstructionError: [number, { Custom: number }] }).InstructionError[1].Custom).toString(16)}`], accounts: null } });
      return pending({ context: { slot: Number(resume.slot ?? 5n) }, value: { err: null, logs: [], unitsConsumed: 1, returnData: null,
        accounts: simulatedAccounts.map(rpcValue) } });
    },
    ...(fundingCostRpc?.missingFee ? {} : { getFeeForMessage: (message: string, config: { commitment: string }) => {
      rpcEvents.push({ method: "getFeeForMessage", commitment: config.commitment });
      if (config.commitment !== "confirmed") return pending({ context: { slot: Number(resume.slot ?? 5n) }, value: null });
      const capture = resume.fundingCostCapture;
      const index = capture?.feeMessages.length ?? 0;
      capture?.feeMessages.push(message);
      const value = fundingCostRpc?.feeValues && index < fundingCostRpc.feeValues.length
        ? fundingCostRpc.feeValues[index] : BigInt(12_345 + index * 1_007);
      return pending({ context: { slot: Number(resume.slot ?? 5n) },
        value });
    } }),
  };
  const discoveryPools: MimirBetaEligiblePool[] = [...(resume.existingSentinelPools ?? [])];
  let discoveryInFlight = 0;
  const dependencies = { deployment, rpc, identity: identityAdapter, ...(resume.classicPublication ? { classicPublication: resume.classicPublication } : {}),
    discovery: {
      searchSpotPools: async ({ baseMint, quoteMint, query, maxPools }: { baseMint: Address; quoteMint: Address; query: string; maxPools: number }) => {
        discoveryInFlight += 1;
        resume.discoveryQueries?.push(query);
        if (resume.discoveryCalls) Object.assign(resume.discoveryCalls, { query, maxPools,
          maxInFlight: Math.max(resume.discoveryCalls.maxInFlight, discoveryInFlight) });
        try {
          await Promise.resolve();
          if (query && resume.exactDiscoveryError) throw resume.exactDiscoveryError;
          if (!query && resume.blankDiscoveryWinner) return { pools: [resume.blankDiscoveryWinner], recommendedPools: [resume.blankDiscoveryWinner] };
          const pools = (resume.missingExistingDiscovery ? [] : discoveryPools.filter((pool) =>
            pool.baseMint === baseMint && pool.quoteMint === quoteMint && (!query || pool.pool === query)))
            .map((pool) => query && resume.exactDiscoverySubstitute ? resume.exactDiscoverySubstitute(pool) : pool).slice(0, maxPools);
          return { pools, recommendedPools: pools };
        } finally { discoveryInFlight -= 1; }
      },
      revalidateSelectedPools: async ({ pools }: { pools: readonly Record<string, unknown>[] }) => {
        if (resume.revalidationCalls) resume.revalidationCalls.count += 1;
        const slot = resume.freshEvidenceSlot ?? resume.slot ?? 5n;
        resume.revalidationCalls?.slots?.push(slot);
        return { slot: resume.slot ?? 5n, pools, freshPools: pools.map((pool) => ({ ...pool,
          minLiquidityNative: (pool.minLiquidityNative as bigint) + (resume.freshFloorDrift ? slot : 1n),
          ...(resume.freshFloorDrift ? { minDepthTo50BpsNative: (pool.minDepthTo50BpsNative as bigint) - slot } : {}),
          evidenceHash: slot.toString(16).padStart(64, "0"), observedSlot: slot, validThroughSlot: slot + 5n,
          readPlan: { ...(pool.readPlan as object), planHash: (slot + 1n).toString(16).padStart(64, "0"),
            context: { observedSlot: slot, observedUnixTimestamp: 1_789_158_000n + slot } } })) };
      } } };
  if (kind === "classic") {
    const clmmV1 = boundary?.source === "clmm-v1";
    const pumpswapV1 = boundary?.source === "pumpswap-v1";
    const pool = { eligibility: "eligible", family: clmmV1 ? "raydium-clmm" : pumpswapV1 ? "pumpswap" : "meteora-damm-v2", programId: addr(30), pool: addr(31),
      descriptorId: "fixture", descriptorHash: "a".repeat(64), canonicalMint0: addr(6), canonicalMint1: addr(2),
      canonicalPairKey: "fixture", direction: "quote-per-base", baseMint: addr(6), quoteMint: addr(2), baseVault: addr(32),
      quoteVault: addr(33), minLiquidityNative: 1n, minDepthTo50BpsNative: 1n, observedSlot: 5n, validThroughSlot: 10n,
      adapterVersion: clmmV1 || pumpswapV1 ? 1 : 0, token2022Mint: clmmV1 || pumpswapV1 ? token2022Address : null,
      token2022PolicyHash: clmmV1 ? "c".repeat(64) : null,
      evidenceHash: "b".repeat(64), creation: { adapterType: clmmV1 ? 1 : pumpswapV1 ? 6 : 7, adapterVersion: clmmV1 || pumpswapV1 ? 1 : 0,
        bindingVariant: clmmV1 ? "routeable" : "direct", tokenProgramId: clmmV1 || pumpswapV1 ? MIMIR_BETA_TOKEN_2022_PROGRAM_ID : tokenProgramId,
        token2022Mint: clmmV1 || pumpswapV1 ? token2022Address : null, vaultAuthority: addr(34), staticAccounts: pumpswapV1 ? [
          { role: "base-mint" as const, address: addr(6) }, { role: "quote-mint" as const, address: addr(2) },
          { role: "base-vault" as const, address: addr(32) }, { role: "quote-vault" as const, address: addr(33) },
          { role: "pool" as const, address: addr(31) }, { role: "global-config" as const, address: addr(35) },
          { role: "fee-config" as const, address: addr(36) }] : [
          { role: "base-vault" as const, address: addr(32) }, { role: "quote-vault" as const, address: addr(33) }, { role: "pool" as const, address: addr(31) },
          ...(clmmV1 ? [{ role: "amm-config" as const, address: addr(35) }, { role: "token2022-mint" as const, address: token2022Address }] : [])], observationState: null,
        operatorGroup: 1, liquidityOwnerGroup: 1, quoteAssetGroup: 1, bridgeOrWrapperGroup: 1,
        oracleSourceClass: 1, upgradeAuthorityGroup: 1 },
      readPlan: clmmV1 ? { allAddresses: [addr(35), addr(36), addr(37), addr(38)], auxiliary: [
        { role: "tick-array-lower", index: null, derivedFrom: [], address: addr(36) },
        { role: "tick-array-active", index: null, derivedFrom: [], address: addr(37) },
        { role: "tick-array-upper", index: null, derivedFrom: [], address: addr(38) },
      ] } : {} };
    return prepareMimirBetaSimpleFeed(dependencies as never, { ...common, ...(resume.ticker ? { ticker: resume.ticker } : {}), authority: creator, identity: { ...common.identity, asset },
      baseMint: addr(6), pools: (resume.pools ?? [pool]) as never, policy: classicPolicy,
      ...(resume.temporalMode ? { temporalMode: resume.temporalMode } : {}),
      ...(resume.variant === undefined ? {} : { variant: resume.variant }),
      ...(resume.frozenFeedId === undefined ? {} : { feedId: resume.frozenFeedId }),
      receipts: resume.receipts, observations: resume.observations,
      preserveDraftPoolEvidence: resume.preserveDraftPoolEvidence,
      creatorCollateralTokenAccount: collateralTokenAccount, allowCollateralFunding: resume.allowCollateralFunding,
      estimateFundingCosts: resume.estimateFundingCosts });
  }
  const components: MimirBetaCompositeComponentInput[] = [];
  let solConversionSourceConfig = resume.solConversionSourceConfig;
  const stagedReadinessWrites = new Set((resume.receipts ?? []).filter(({ stepId }) =>
    stepId === "composite:existing-ready" || stepId.startsWith("composite:existing-ready:")
  ).flatMap(({ reviewedStep }) => reviewedStep.step.expectedWrites.map(({ address }) => address)));
  const addExistingClassic = async (pools: readonly MimirBetaEligiblePool[], options: Readonly<{
    stale?: true; headerMismatch?: true; ready?: true; nativeReady?: true; nativeStale?: true; mixed?: true; authenticated?: true; variant?: number;
  }> = {}) => {
    discoveryPools.push(...pools.filter((pool) => !discoveryPools.includes(pool)));
    for (const pool of pools) {
      if (!accounts.has(pool.baseMint)) add(pool.baseMint, tokenProgramId, mint());
      if (!accounts.has(pool.quoteMint)) add(pool.quoteMint, tokenProgramId, mint());
      for (const binding of pool.creation.staticAccounts) if (!accounts.has(binding.address)) {
        const mintAddress = binding.role === "base-vault" ? pool.baseMint : binding.role === "quote-vault" ? pool.quoteMint : null;
        add(binding.address, mintAddress ? pool.creation.tokenProgramId : pool.programId,
          mintAddress ? vault(mintAddress, pool.creation.vaultAuthority) : Uint8Array.of(1), binding.role === "market-program");
      }
    }
    const feedId = await deriveMimirBetaClassicFeedId(pools[0]!.baseMint, pools[0]!.quoteMint, options.variant ?? 0);
    const feedPdas = await deriveMimirBetaFeedPdas({ programId: mimirProgramId, feedId });
    const facts = [...new Map(pools.flatMap((pool) => pool.creation.staticAccounts.map(({ address }) => {
      const account = accounts.get(address)!; return [address, { address, owner: account.owner, executable: account.executable }] as const;
    }))).values()];
    const seedArtifacts = await buildMimirBetaClassicSourceArtifacts({ programId: mimirProgramId, feedId,
      baseMint: pools[0]!.baseMint, quoteMint: pools[0]!.quoteMint, pools, physicalAccounts: facts });
    const artifacts = await buildMimirBetaClassicSourceArtifacts({ programId: mimirProgramId, feedId,
      baseMint: pools[0]!.baseMint, quoteMint: pools[0]!.quoteMint, pools, physicalAccounts: facts,
      authoritativeSources: seedArtifacts.artifacts.map(({ source }, index) => ({ ...source,
        sourceConfigRevision: 1n, sourceSetRevision: 1n })) });
    const planHash = await computeMimirBetaClassicPlanHash({ feedId, profile: 0, riskTier: 1, minSources: pools.length,
      minVenues: artifacts.lifecycleGroupCount, minCorrelationGroups: artifacts.lifecycleGroupCount, maxDispersionBps: 100,
      maxSourceActivityAgeSlots: 10, priceExponent: -8, baseMint: pools[0]!.baseMint, quoteMint: pools[0]!.quoteMint,
      sourceSetRoot: artifacts.sourceSetRoot, staticAccountsRoot: artifacts.staticAccountsRoot, twap: feedPdas.twap[0],
      anchorPolicyHash: classicPolicy.anchorPolicyHash, adapterMask: artifacts.adapterMask });
    const feed = new Uint8Array(352); feed.set(utf8("MIMIRCFG")); putU16(feed, 8, 1); putU16(feed, 10, 352);
    feed.set(addressBytes(feedId), CONFIG_OFFSETS.feedId); feed.set(addressBytes(pools[0]!.baseMint), CONFIG_OFFSETS.baseMint);
    feed.set(addressBytes(pools[0]!.quoteMint), CONFIG_OFFSETS.quoteMint); new DataView(feed.buffer).setInt32(CONFIG_OFFSETS.priceExponent, -8, true);
    feed[CONFIG_OFFSETS.riskTier] = 1; feed[CONFIG_OFFSETS.lifecycleState] = 3; feed[CONFIG_OFFSETS.baseDecimals] = 6;
    feed[CONFIG_OFFSETS.quoteDecimals] = 6; feed[CONFIG_OFFSETS.minSourceCount] = pools.length;
    putU16(feed, CONFIG_OFFSETS.maxSourceActivityAgeSlots, 10); putU16(feed, CONFIG_OFFSETS.maxSnapshotAgeSlots, 20);
    feed.set(artifacts.sourceSetRoot, CONFIG_OFFSETS.sourceSetHash); feed.set(addressBytes(feedPdas.sourcingPlan[0]), CONFIG_OFFSETS.defaultSourcingPlan);
    feed.set(classicPolicy.anchorPolicyHash, CONFIG_OFFSETS.anchorPolicyHash); feed.set(classicPolicy.nativeExceptionHash, CONFIG_OFFSETS.nativeExceptionHash);
    putU64(feed, CONFIG_OFFSETS.feedConfigRevision, 1n); putU64(feed, CONFIG_OFFSETS.registryEpoch, 1n); feed[CONFIG_OFFSETS.bump] = feedPdas.feed[1];
    feed.set(addressBytes(addr(90)), 320); decodeMimirBetaLiveFeed(feed); add(feedPdas.feed[0], mimirProgramId, feed);
    add(addr(90), deployment.mplCoreProgramId, Uint8Array.from(coreAssetData(addr(95), deployment.physicalCollection)));
    // addr(95) intentionally has no account before payout.
    const plan = new Uint8Array(320); plan.set(utf8("MIMIRPLN")); putU16(plan, 10, 320); plan.set(addressBytes(feedId), PLAN_OFFSETS.feedId);
    plan[PLAN_OFFSETS.riskTier] = 1; plan[PLAN_OFFSETS.minSources] = pools.length; plan[PLAN_OFFSETS.minVenues] = artifacts.lifecycleGroupCount;
    plan[PLAN_OFFSETS.minCorrelationGroups] = artifacts.lifecycleGroupCount; putU16(plan, PLAN_OFFSETS.maxDispersionBps, 100);
    putU16(plan, PLAN_OFFSETS.maxSourceActivityAgeSlots, 10); new DataView(plan.buffer).setInt32(PLAN_OFFSETS.priceExponent, -8, true);
    plan.set(addressBytes(pools[0]!.baseMint), PLAN_OFFSETS.baseMint); plan.set(addressBytes(pools[0]!.quoteMint), PLAN_OFFSETS.quoteMint);
    plan.set(artifacts.sourceSetRoot, PLAN_OFFSETS.sourceSetHash); plan.set(artifacts.staticAccountsRoot, PLAN_OFFSETS.accountsHash);
    plan.set(planHash, PLAN_OFFSETS.planHash); plan.set(addressBytes(feedPdas.twap[0]), PLAN_OFFSETS.twapState);
    plan.set(classicPolicy.anchorPolicyHash, PLAN_OFFSETS.anchorPolicyHash); putU64(plan, PLAN_OFFSETS.adapterMask, artifacts.adapterMask);
    plan[PLAN_OFFSETS.bump] = feedPdas.sourcingPlan[1]; plan[PLAN_OFFSETS.hashSchemeVersion] = 1; putU16(plan, PLAN_OFFSETS.ringVersion, 1);
    plan[PLAN_OFFSETS.accountsBindingVersion] = 1; await decodeMimirBetaLivePlan(plan); add(feedPdas.sourcingPlan[0], mimirProgramId, plan);
    for (const [index, artifact] of artifacts.artifacts.entries()) {
      const source = Uint8Array.from(buildTestSourceConfigHeader(index)); source.set(addressBytes(feedId), SOURCE_OFFSETS.feedId);
      source[SOURCE_OFFSETS.sourceIndex] = index; source[SOURCE_OFFSETS.adapterType] = artifact.source.adapterType;
      source[SOURCE_OFFSETS.direction] = artifact.source.direction; putU16(source, SOURCE_OFFSETS.adapterVersion, artifact.source.adapterVersion);
      for (const [offset, value] of [[SOURCE_OFFSETS.venueGroup, artifact.source.venueGroup], [SOURCE_OFFSETS.operatorGroup, artifact.source.operatorGroup],
        [SOURCE_OFFSETS.liquidityOwnerGroup, artifact.source.liquidityOwnerGroup], [SOURCE_OFFSETS.routeCorrelationGroup, artifact.source.routeCorrelationGroup],
        [SOURCE_OFFSETS.quoteAssetGroup, artifact.source.quoteAssetGroup], [SOURCE_OFFSETS.bridgeOrWrapperGroup, artifact.source.bridgeOrWrapperGroup],
        [SOURCE_OFFSETS.oracleSourceClass, artifact.source.oracleSourceClass], [SOURCE_OFFSETS.upgradeAuthorityGroup, artifact.source.upgradeAuthorityGroup],
        [SOURCE_OFFSETS.maxSourceWeightBps, artifact.source.maxSourceWeightBps]] as const) putU16(source, offset, value);
      putU128(source, SOURCE_OFFSETS.minLiquidityNative, artifact.source.minLiquidityNative);
      putU128(source, SOURCE_OFFSETS.minDepthTo50BpsNative, artifact.source.minDepthTo50BpsNative);
      for (const [offset, value] of [[SOURCE_OFFSETS.programId, artifact.source.programId], [SOURCE_OFFSETS.poolOrMarket, artifact.source.poolOrMarket],
        [SOURCE_OFFSETS.baseVault, artifact.source.baseVault], [SOURCE_OFFSETS.quoteVault, artifact.source.quoteVault],
        [SOURCE_OFFSETS.baseMint, pools[0]!.baseMint], [SOURCE_OFFSETS.quoteMint, pools[0]!.quoteMint],
        [SOURCE_OFFSETS.tokenProgram, artifact.source.tokenProgram], [SOURCE_OFFSETS.vaultAuthority, artifact.source.vaultAuthority]] as const) source.set(addressBytes(value), offset);
      putU64(source, SOURCE_OFFSETS.sourceConfigRevision, 1n); putU64(source, SOURCE_OFFSETS.sourceSetRevision, 1n);
      source[SOURCE_OFFSETS.bump] = (await deriveMimirBetaPda({ programId: mimirProgramId, seed: "source_config",
        values: [addressBytes(feedId), Uint8Array.of(index)] }))[1]; add(artifact.sourceConfig, mimirProgramId, source);
      const readySlot = resume.existingReadySlot ?? resume.slot ?? compositeSimulationSlot;
      const stagedReady = stagedReadinessWrites.has(artifact.sourceRing);
      const stale = (options.stale || options.nativeStale) && !stagedReady;
      const ready = options.ready || options.nativeReady || stagedReady;
      const ring = stale ? atomicRing(1n) : ready ? atomicRing(readySlot) : new Uint8Array(544);
      ring.set(utf8("MIMIRRNG")); putU16(ring, 10, 544); ring.set(addressBytes(feedId), RING_OFFSETS.feedId);
      ring[RING_OFFSETS.sourceIndex] = index; ring[RING_OFFSETS.status] = stale || ready ? 0 : 2; putU16(ring, RING_OFFSETS.ringVersion, 1);
      ring[RING_OFFSETS.adapterType] = artifact.source.adapterType; putU64(ring, RING_OFFSETS.sourceConfigRevision, 1n);
      putU64(ring, RING_OFFSETS.sourceSetRevision, 1n); ring.set(addressBytes(artifact.sourceConfig), RING_OFFSETS.sourceConfig);
      ring.set(addressBytes(artifact.source.poolOrMarket), RING_OFFSETS.poolOrMarket); ring.set(planHash, RING_OFFSETS.selectedPlanHash);
      if (stagedReady && resume.stagedReadinessInvalid === "malformed") ring[0] = 0;
      if (stagedReady && resume.stagedReadinessInvalid === "future") putU64(ring, RING_OFFSETS.completedEndSlot, readySlot + 1n);
      if (stagedReady && resume.stagedReadinessInvalid === "binding") ring.set(addressBytes(addr(99)), RING_OFFSETS.sourceConfig);
      if (options.headerMismatch && index === 0) ring.set(addressBytes(addr(99)), RING_OFFSETS.poolOrMarket);
      ring[RING_OFFSETS.bump] = (await deriveMimirBetaPda({ programId: mimirProgramId, seed: "source_ring",
        values: [addressBytes(feedId), Uint8Array.of(index), Uint8Array.of(1, 0)] }))[1];
      putU16(ring, RING_OFFSETS.sourceWeightBps, artifact.source.maxSourceWeightBps);
      putU16(ring, RING_OFFSETS.routeCorrelationGroup, artifact.source.routeCorrelationGroup);
      if (options.authenticated) ring[RING_OFFSETS.windowFlags] |= 2;
      const ringData = resume.existingDammRing784 && stale && artifact.source.adapterType === 7
        ? extendedDammRing(ring, 1n) : ring;
      add(artifact.sourceRing, mimirProgramId, ringData);
      if (resume.existingDammRingLamports !== undefined &&
          (resume.existingDammRingAddress === undefined || resume.existingDammRingAddress === artifact.sourceRing)) {
        accounts.get(artifact.sourceRing)!.lamports = resume.existingDammRingLamports;
      }
    }
    const stagedSnapshot = stagedReadinessWrites.has(feedPdas.snapshot[0]);
    const snapshotStale = (options.stale || options.nativeStale) && !stagedSnapshot;
    const snapshotReady = options.ready || options.nativeReady || stagedSnapshot;
    const snapshot = snapshotStale ? Uint8Array.from(atomicSnapshot(1n, pools.length, feedId)) : snapshotReady
      ? Uint8Array.from(atomicSnapshot(resume.existingReadySlot ?? resume.slot ?? compositeSimulationSlot, pools.length, feedId)) : new Uint8Array(512);
    snapshot.set(utf8("MIMIRSNP")); putU16(snapshot, 10, 512);
    snapshot.set(addressBytes(feedId), OFFSETS.feedId); snapshot.set(addressBytes(feedPdas.feed[0]), OFFSETS.feedConfig);
    putU64(snapshot, OFFSETS.registryEpoch, 1n); putU64(snapshot, OFFSETS.feedConfigRevision, 1n);
    snapshot[OFFSETS.status] = snapshotStale || snapshotReady ? 0 : 3;
    snapshot[OFFSETS.routeabilityStatus] = snapshotStale || snapshotReady ? 0 : 5;
    snapshot[OFFSETS.riskTier] = 1; new DataView(snapshot.buffer).setInt32(OFFSETS.priceExponent, -8, true);
    if (snapshotStale) putU64(snapshot, OFFSETS.validUntilSlot, 2n);
    if (options.mixed) snapshot[OFFSETS.snapshotSource] = 5;
    if (options.nativeReady || options.nativeStale) {
      snapshot[OFFSETS.snapshotSource] = 2;
      putU64(snapshot, OFFSETS.oldestSourceActivitySlot, options.nativeStale ? 1n : resume.slot ?? compositeSimulationSlot);
    }
    snapshot.set(planHash, OFFSETS.sourcingPlanHash); snapshot.set(classicPolicy.anchorPolicyHash, OFFSETS.anchorPolicyHash);
    snapshot.set(classicPolicy.nativeExceptionHash, OFFSETS.nativeExceptionHash); add(feedPdas.snapshot[0], mimirProgramId, snapshot);
    return { feedId, sourceConfig: artifacts.artifacts[0]!.sourceConfig, snapshot: feedPdas.snapshot[0], artifacts };
  };
  const realisticBaseMints = [addr(123), addr(112), addr(142), addr(100), addr(168)] as const;
  const directPool = (index: number, baseMint: Address = realisticBaseMints[index]!, quoteMint: Address = rootQuoteMint): MimirBetaEligiblePool => ({
    eligibility: "eligible", family: "meteora-damm-v2", adapterVersion: 0, token2022Mint: null, token2022PolicyHash: null, programId: addr(47), pool: addr(200 + index),
    descriptorId: `composite-existing-${index}`, descriptorHash: index.toString(16).padStart(64, "0"), readPlan: {} as never,
    canonicalMint0: baseMint, canonicalMint1: quoteMint, canonicalPairKey: `composite-existing-${index}`,
    direction: "quote-per-base", baseMint, quoteMint, baseVault: addr(210 + index), quoteVault: addr(220 + index),
    minLiquidityNative: 1n, minDepthTo50BpsNative: 1n, observedSlot: 5n, validThroughSlot: 10n,
    evidenceHash: (index + 10).toString(16).padStart(64, "0"), creation: { adapterType: 7, adapterVersion: 0,
      bindingVariant: "direct", tokenProgramId, token2022Mint: null, vaultAuthority: addr(230 + index), staticAccounts: [
        { role: "base-vault", address: addr(210 + index) }, { role: "quote-vault", address: addr(220 + index) },
        { role: "pool", address: addr(200 + index) }], observationState: null, operatorGroup: 1,
      liquidityOwnerGroup: 1, quoteAssetGroup: 1, bridgeOrWrapperGroup: 1, oracleSourceClass: 1,
      upgradeAuthorityGroup: 1 },
  });
  const defaultDirectPools: MimirBetaEligiblePool[] = [];
  for (let index = 0; index < (resume.componentCount ?? 5); index += 1) {
    const pool = directPool(index, realisticBaseMints[index]!, resume.solQuotedComponent && index === (resume.componentCount ?? 5) - 1
      ? nativeSolMint : rootQuoteMint);
    defaultDirectPools.push(pool);
    const existing = await addExistingClassic([pool], resume.sentinelOrdinary ? {} : { ready: true });
    components.push({ feedId: existing.feedId, sourceConfig: existing.sourceConfig, quantityX64: 1n });
  }
  if (resume.existingSentinelPools) {
    const existing = await addExistingClassic(resume.existingSentinelPools, {
      stale: resume.existingAtomicStale, headerMismatch: resume.existingSentinelHeaderMismatch,
      authenticated: resume.existingAuthenticated,
    });
    components[0] = { feedId: existing.feedId, sourceConfig: existing.sourceConfig, quantityX64: 1n };
    if (resume.useExistingSentinelConversion) solConversionSourceConfig = existing.artifacts.artifacts[1]!.sourceConfig;
  }
  if (resume.nativeConverter) {
    discoveryPools.push(resume.nativeConverter.pool);
    for (const account of resume.nativeConverter.before) {
      const data = Uint8Array.from(account.data);
      if (account.address === pdas.registry[0]) data.fill(0, 48, 80);
      add(account.address, account.owner, data, account.executable);
    }
    solConversionSourceConfig = resume.nativeConverter.sourceConfig;
  }
  if (resume.useCanonicalSolConversion) {
    const pool = directPool(5, "So11111111111111111111111111111111111111112" as Address); defaultDirectPools.push(pool);
    const conversion = await addExistingClassic([pool],
      resume.nativeDeepConversion ? { nativeReady: true } : resume.staleNativeDeepConversion ? { nativeStale: true } : resume.mixedConversion ? { ready: true, mixed: true } : { ready: true });
    solConversionSourceConfig = conversion.sourceConfig;
  }
  assert.equal(new Set(defaultDirectPools.flatMap((pool) => [pool.pool, pool.baseVault, pool.quoteVault, pool.baseMint])).size,
    defaultDirectPools.length * 4, "default direct-pool fixture roles are globally disjoint");
  for (const pool of defaultDirectPools) {
    assert.deepEqual(accounts.get(pool.pool), { owner: pool.programId, executable: false, lamports: 10n, data: Uint8Array.of(1) });
    assert.deepEqual(accounts.get(pool.baseMint), { owner: tokenProgramId, executable: false, lamports: 10n, data: mint() });
    assert.deepEqual(accounts.get(pool.baseVault), { owner: tokenProgramId, executable: false, lamports: 10n,
      data: vault(pool.baseMint, pool.creation.vaultAuthority) });
    assert.deepEqual(accounts.get(pool.quoteVault), { owner: tokenProgramId, executable: false, lamports: 10n,
      data: vault(pool.quoteMint, pool.creation.vaultAuthority) });
  }
  if (resume.reverseComponents) components.reverse();
  if (resume.compositeCreateClassicPool) {
    const pool = resume.compositeCreateClassicPool as MimirBetaEligiblePool;
    const feedId = await deriveMimirBetaClassicFeedId(pool.baseMint, pool.quoteMint, resume.compositeCreateClassicVariant ?? 0);
    const [sourceConfig] = await deriveMimirBetaPda({ programId: mimirProgramId, seed: "source_config",
      values: [addressBytes(feedId), Uint8Array.of(0)] });
    components[resume.compositeCreateClassicIndex ?? (resume.existingSentinelPools ? 1 : 0)] = { feedId, sourceConfig, quantityX64: 1n, createClassic: { baseMint: pool.baseMint,
      ticker: "CHILD", pool, identity: { ...common.identity, asset: addr(50) }, policy: classicPolicy,
      ...(resume.compositeCreateClassicVariant !== undefined ? { variant: resume.compositeCreateClassicVariant } : {}) } };
    if (resume.useFreshClassicConversion) solConversionSourceConfig = sourceConfig;
    if (resume.occupiedCompositeClassic) {
      const existing = await addExistingClassic([pool], { ready: true, variant: resume.compositeCreateClassicVariant ?? 0 });
      assert.equal(existing.sourceConfig, sourceConfig);
      const feedPdas = await deriveMimirBetaFeedPdas({ programId: mimirProgramId, feedId });
      const feedData = accounts.get(feedPdas.feed[0])!.data;
      new DataView(feedData.buffer, feedData.byteOffset, feedData.byteLength).setUint32(12, 1, true);
      feedData.set(encodeMimirBetaTicker("CHILD"), 313);
      feedData.set(addressBytes(addr(50)), 320);
      add(addr(50), deployment.mplCoreProgramId, Uint8Array.from(coreAssetData(creator, deployment.physicalCollection)));
      const [childTicker, childTickerBump] = await deriveMimirBetaTickerPda(mimirProgramId, "CHILD");
      const claim = new Uint8Array(43); claim.set(utf8("MIMIRTIK")); claim[8] = 1; claim[9] = 2; claim[10] = childTickerBump;
      claim.set(addressBytes(feedPdas.feed[0]), 11); add(childTicker, mimirProgramId, claim);
    }
  }
  for (const [index, candidate] of (resume.compositeCreateClassicPools ?? []).entries()) {
    const pool = candidate as MimirBetaEligiblePool;
    const feedId = await deriveMimirBetaClassicFeedId(pool.baseMint, pool.quoteMint);
    const [sourceConfig] = await deriveMimirBetaPda({ programId: mimirProgramId, seed: "source_config",
      values: [addressBytes(feedId), Uint8Array.of(0)] });
    components[index] = { feedId, sourceConfig, quantityX64: 1n, createClassic: { baseMint: pool.baseMint,
      ticker: `CHILD${index}`, pool, identity: { ...common.identity, asset: addr(50 + index) }, policy: classicPolicy } };
  }
  for (const receipt of resume.receipts ?? []) {
    if (!receipt.stepId.startsWith("composite:classic-activate:")) continue;
    const index = Number(receipt.stepId.slice(-1)); const component = components[index]!;
    const [sourceRing] = await deriveMimirBetaPda({ programId: mimirProgramId, seed: "source_ring",
      values: [addressBytes(component.feedId), Uint8Array.of(0), Uint8Array.of(1, 0)] });
    const ring = atomicRing(resume.existingReadySlot ?? resume.slot ?? compositeSimulationSlot); ring.set(addressBytes(component.feedId), RING_OFFSETS.feedId);
    ring.set(addressBytes(component.sourceConfig), RING_OFFSETS.sourceConfig); ring[RING_OFFSETS.adapterType] = 7;
    if (index === 1 && resume.stagedPrefixInvalid === "malformed") ring[0] = 0;
    if (index === 1 && resume.stagedPrefixInvalid === "future") putU64(ring, RING_OFFSETS.completedEndSlot, (resume.slot ?? compositeSimulationSlot) + 1n);
    add(sourceRing, mimirProgramId, ring);
  }
  for (const component of components) {
    if (component.createClassic || accounts.get(component.sourceConfig)?.data.length === 384) continue;
    const sourceData = buildTestSourceConfigHeader(0, (data) => { data.set(addressBytes(component.feedId), 16); data[49] = 7; });
    add(component.sourceConfig as Address, mimirProgramId, Uint8Array.from(sourceData));
    const [sourceRing] = await deriveMimirBetaPda({ programId: mimirProgramId, seed: "source_ring",
      values: [addressBytes(component.feedId), Uint8Array.of(0), Uint8Array.of(1, 0)] });
    const [snapshot] = await deriveMimirBetaPda({ programId: mimirProgramId, seed: "feed_snapshot", values: [addressBytes(component.feedId)] });
    const ringData = atomicRing(resume.slot ?? compositeSimulationSlot); ringData.set(addressBytes(component.feedId), 16);
    ringData.set(addressBytes(component.sourceConfig), 216); add(sourceRing, mimirProgramId, ringData);
    add(snapshot, mimirProgramId, Uint8Array.from(atomicSnapshot(resume.slot ?? compositeSimulationSlot, 1, component.feedId)));
  }
  if (solConversionSourceConfig && !resume.useFreshClassicConversion && !accounts.has(solConversionSourceConfig)) {
    const conversionFeed = addr(29); const sourceData = buildTestSourceConfigHeader(0, (data) => { data.set(addressBytes(conversionFeed), 16); data[49] = 7; });
    add(solConversionSourceConfig, mimirProgramId, Uint8Array.from(sourceData));
    const [snapshot] = await deriveMimirBetaPda({ programId: mimirProgramId, seed: "feed_snapshot", values: [addressBytes(conversionFeed)] });
    add(snapshot, mimirProgramId, Uint8Array.from(atomicSnapshot(resume.slot ?? compositeSimulationSlot, 1, conversionFeed)));
  }
  for (const receipt of resume.receipts ?? []) {
    if (receipt.stepId.startsWith("composite:classic-activate:")) {
      const stagedAsset = receipt.reviewedStep.review.identityAsset;
      const index = Number(receipt.stepId.slice(-1)); const component = components[index]!;
      if (resume.finalizedClassicOwnerOverride !== undefined) {
        if (!accounts.has(component.sourceConfig)) {
          const sourceData = buildTestSourceConfigHeader(0, (data) => {
            data.set(addressBytes(component.feedId), 16); data[49] = 7;
          });
          add(component.sourceConfig, mimirProgramId, Uint8Array.from(sourceData));
        }
        add(stagedAsset, deployment.mplCoreProgramId,
          Uint8Array.from(coreAssetData(resume.finalizedClassicOwnerOverride, deployment.physicalCollection)));
        finalizedClassicAssets.add(stagedAsset);
      } else if (!accounts.has(stagedAsset)) add(stagedAsset, deployment.mplCoreProgramId,
        Uint8Array.from(coreAssetData(creator, deployment.physicalCollection)));
    }
  }
  resume.componentInputCapture?.push(...components);
  const recoveryIdentity = resume.recoveryIntent?.identityAsset ?? asset;
  const recoveryComponents = resume.recoveryIntent?.componentQuantityX64 === undefined ? components : components.map((component, index) =>
    index === 0 ? { ...component, quantityX64: resume.recoveryIntent!.componentQuantityX64! } : component);
  const defaultReconciliationRpc: Parameters<typeof observeMimirBetaReceipt>[0]["rpc"] = {
    getTransaction: () => pending(null),
    getAccountInfo: (address) => rpc.getAccountInfo(address),
    getMultipleAccounts: (addresses, config) => rpc.getMultipleAccounts(addresses, config as { commitment: string }),
    getSignatureStatuses: () => pending({ context: { slot: Number(resume.slot ?? 5n) }, value: [null] }),
    isBlockhashValid: () => pending({ context: { slot: Number(resume.slot ?? 5n) }, value: true }),
  };
  const compositeArgs = { ...common, ticker: resume.recoveryIntent?.ticker ?? resume.ticker ?? common.ticker, quoteMint: rootQuoteMint,
    authority: creator, identity: { ...common.identity, asset: recoveryIdentity },
    creatorCollateralTokenAccount: collateralTokenAccount,
    displayName: resume.displayName ?? common.displayName,
    components: recoveryComponents, solConversionSourceConfig,
    policy: { ...compositePolicy, maxComponentSnapshotAgeSlots: resume.maxComponentSnapshotAgeSlots ?? compositePolicy.maxComponentSnapshotAgeSlots },
    receipts: resume.receipts, observations: resume.observations,
    preserveDraftPoolEvidence: resume.preserveDraftPoolEvidence,
    allowCollateralFunding: resume.allowCollateralFunding, estimateFundingCosts: resume.estimateFundingCosts };
  return resume.configuredRecovery
    ? prepareMimirBetaConfiguredCompositeActivation(dependencies as never,
      { ...compositeArgs, reconciliationRpc: resume.reconciliationRpc ?? defaultReconciliationRpc })
    : prepareMimirBetaCompositeFeed(dependencies as never, compositeArgs);
}

async function proveSignerVectorLineage(kind: "classic" | "composite", steps: readonly MimirBetaPlanStep[],
  expected: readonly Readonly<{ id: MimirBetaStepId; signers: readonly Address[] }>[]) {
  assert.equal(steps.length, expected.length);
  assert.deepEqual(steps.map((step) => ({ id: step.stepId, signers: step.requiredSigners })), expected);
  for (const [index, draftStep] of steps.entries()) {
    const instructionCount = draftStep.stepId.endsWith(":activate") ? 3 : 1;
    const instructions = Array.from({ length: instructionCount }, (_, instructionIndex) => ({ programAddress: addr(90 + instructionIndex),
      accounts: draftStep.requiredSigners.slice(1).map((address) => ({ address, isSigner: true, isWritable: false })),
      data: Uint8Array.of(index, instructionIndex) }));
    const transaction = await compileMimirBetaTransactionV1({ feePayer: addr(1), recentBlockhash: "11111111111111111111111111111111",
      lastValidBlockHeight: 99n, instructions });
    assert.deepEqual(transaction.requiredSigners, draftStep.requiredSigners);
    assert.equal(transaction.serializedTransaction[0], 0x81);
    assert.equal(transaction.packet.signatureCount, draftStep.requiredSigners.length);
    const expectedWritesHash = await createExpectedWritesHash(draftStep.expectedWrites);
    const stepIntentHash = await createStepIntentHash({ draftHash: (kind === "classic" ? "a" : "b").repeat(64), step: draftStep, expectedWritesHash });
    const reviewBase = { schema: "mimir-beta-creation-review" as const, version: 1 as const,
      draftHash: (kind === "classic" ? "a" : "b").repeat(64), stepId: draftStep.stepId, kind, cluster: "localnet" as const,
      programId: addr(20), authority: addr(1), feedId: addr(21), feed: addr(22), identityAsset: addr(3),
      ticker: common.ticker, displayName: kind === "composite" ? common.displayName : null,
      requiredSigners: transaction.requiredSigners, instructions: await Promise.all(instructions.map(async (instruction) => ({
        programAddress: instruction.programAddress, accounts: instruction.accounts, dataBase64: base64(instruction.data),
        dataSha256: hex(await sha256(instruction.data)) }))), expectedWrites: draftStep.expectedWrites,
      messageHash: transaction.messageHash, stepIntentHash, expectedWritesHash,
      packet: transaction.packet, simulation: { status: "succeeded" as const, contextSlot: 5n, unitsConsumed: 1n,
        logsHash: "c".repeat(64), returnDataHash: null, error: null }, warnings: [] };
    const review = await createReviewHash(reviewBase);
    const receipt = await signedStageReceipt({ step: draftStep, transaction, review: reviewBase, ...review });
    const hydrated = await authenticateMimirBetaReviewedStep(receipt);
    assert.deepEqual(hydrated.step.requiredSigners, draftStep.requiredSigners);
    assert.deepEqual(hydrated.review.requiredSigners, transaction.requiredSigners);
  }
}

async function provePreparedNext(prepared: Awaited<ReturnType<typeof prepareMimirBetaSimpleFeed>>) {
  assert.ok(prepared.next);
  assert.deepEqual(prepared.next.step.requiredSigners, prepared.plan.steps[0]!.requiredSigners);
  assert.deepEqual(prepared.next.review.requiredSigners, prepared.next.transaction.requiredSigners);
  assert.equal(prepared.next.transaction.serializedTransaction[0], 0x81);
  const receipt = await signedStageReceipt(prepared.next);
  assert.deepEqual((await authenticateMimirBetaReviewedStep(receipt)).step.requiredSigners, prepared.next.step.requiredSigners);
}

const creator = addr(1); const governanceAuthority = addr(5); const approver = addr(6); const asset = addr(3);
for (const token2022Side of ["base", "quote"] as const) {
  const prepared = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
    creationBoundary: { source: "clmm-v1", token2022Side },
  });
  assert.equal(prepared.selectedPools?.[0]!.creation.adapterType, 1);
  assert.equal(prepared.selectedPools?.[0]!.creation.adapterVersion, 1);
  assert.equal(prepared.selectedPools?.[0]!.creation.token2022Mint, token2022Side === "base" ? addr(6) : addr(2));
  assert.ok(prepared.plan.steps.length > 0, `prepared CLMM V1 creation with Token-2022 on ${token2022Side}`);
}
const pumpswapV1Prepared = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
  creationBoundary: { source: "pumpswap-v1", token2022Side: "base" },
});
assert.equal(pumpswapV1Prepared.selectedPools?.[0]!.creation.adapterType, 6);
assert.equal(pumpswapV1Prepared.selectedPools?.[0]!.creation.adapterVersion, 1);
assert.equal(pumpswapV1Prepared.selectedPools?.[0]!.creation.token2022Mint, addr(6));
assert.equal(pumpswapV1Prepared.next!.step.expectedWrites.find((write) => write.description.includes("ready source ring"))
  ?.dataLengthAfter, 544, "non-DAMM adapter retains its exact 544-byte ring");
assert.deepEqual(pumpswapV1Prepared.selectedPools?.[0]!.creation.staticAccounts.map((entry) => entry.role),
  ["base-mint", "quote-mint", "base-vault", "quote-vault", "pool", "global-config", "fee-config"]);
assert.ok(pumpswapV1Prepared.plan.steps.length > 0, "prepared PumpSwap V1 Simple feed with bound metadata base");
const tags = (prepared: typeof pumpswapV1Prepared) => prepared.next!.transaction.instructions
  .filter((instruction) => instruction.programAddress === prepared.plan.programId).map((instruction) => instruction.data[0]);
assert.ok(tags(pumpswapV1Prepared).includes(82), "positive-fee PumpSwap activation fuses tag 82");
assert.equal(pumpswapV1Prepared.snapshot, undefined);
const pumpswapV1Repeat = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
  creationBoundary: { source: "pumpswap-v1", token2022Side: "base" },
});
assert.equal(pumpswapV1Repeat.next!.transaction.messageHash, pumpswapV1Prepared.next!.transaction.messageHash);
const zeroFeePrepared = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
  creationBoundary: { source: "pumpswap-v1", token2022Side: "base" },
  pools: [{ ...pumpswapV1Prepared.selectedPools![0]!, pointOnly: true }], simulatedPointOnlyRing: true,
});
assert.ok(!tags(zeroFeePrepared).includes(82), "zero-fee PumpSwap activation omits tag 82");
assert.ok(tags(zeroFeePrepared).includes(77), "zero-fee PumpSwap activation still writes its point-only ring");
assert.equal(zeroFeePrepared.snapshot, "warming");
for (const pointOnly of [true, false]) {
  const depth = 1_001n, pool = { ...pumpswapV1Prepared.selectedPools![0]!, minDepthTo50BpsNative: depth, ...(pointOnly ? { pointOnly } : {}) };
  const prepared = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
    creationBoundary: { source: "pumpswap-v1", token2022Side: "base" }, pools: [pool], simulatedPointOnlyRing: pointOnly });
  const stored = (value: bigint) => { const bytes = Buffer.alloc(16); bytes.writeBigUInt64LE(value);
    return prepared.next!.transaction.instructions.some((instruction) => Buffer.from(instruction.data).includes(bytes)); };
  assert.deepEqual([stored(500n), stored(900n)], [true, false]);
}
assert.deepEqual([zeroFeePrepared.readiness?.status, zeroFeePrepared.readiness?.requiredCount,
  zeroFeePrepared.readiness?.requiredSpanSeconds], ["warming", 13, 120n]);
const pointPrepared = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
  creationBoundary: { source: "pumpswap-v1", token2022Side: "base" },
  pools: [{ ...pumpswapV1Prepared.selectedPools![0]!, pointOnly: true }], simulatedPointOnlyRing: true, temporalMode: "current-point",
});
assert.equal(pointPrepared.snapshot, undefined, "point creation has no warm-up stage");
assert.equal(pointPrepared.readiness, undefined);
assert.deepEqual(pointPrepared.plan.steps.map((step) => step.stepId).slice(-2), ["classic:activate", "classic:ready"], "point [77,83] runs after activation");
const pointIxs = pointPrepared.next!.transaction.instructions.filter((instruction) => instruction.programAddress === pointPrepared.plan.programId);
assert.ok(!pointIxs.some((instruction) => instruction.data[0] === 77 || instruction.data[0] === 83), "activation keeps point publication out of its writable-config transaction");
assert.ok(pointIxs.some((instruction) => instruction.data[0] === 78 && instruction.data[1] === 1 && instruction.data[2 + 34] === 0x81),
  "compact source carries the point bit");
for (const pointProbe of ["ok", "err"] as const) {
  const prepared = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
    creationBoundary: { source: "pumpswap-v1", token2022Side: "base" }, pointProbe,
    pools: [{ ...pumpswapV1Prepared.selectedPools![0]!, pointOnly: true }], simulatedPointOnlyRing: true, temporalMode: "current-point",
  });
  const ids = prepared.plan.steps.map((step) => step.stepId);
  const tags = prepared.next!.transaction.instructions.filter((instruction) => instruction.programAddress === prepared.plan.programId)
    .map((instruction) => instruction.data[0]);
  if (pointProbe === "ok") {
    assert.deepEqual(ids.slice(-1), ["classic:activate"], "fitting point classic fuses into one activation");
    assert.deepEqual(tags.slice(-2), [77, 83], "fused activation ends with point [77,83]");
    assert.ok(prepared.next!.review.expectedWrites.some((write) => write.address === prepared.plan.feed), "fused activation keeps expected writes");
  } else {
    assert.deepEqual(ids.slice(-2), ["classic:activate", "classic:ready"], "probe refusal keeps the split");
    assert.ok(!tags.includes(77) && !tags.includes(83));
  }
  const resumed = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
    creationBoundary: { source: "pumpswap-v1", token2022Side: "base" }, pointProbe: pointProbe === "ok" ? "err" : "ok",
    pools: prepared.selectedPools!, simulatedPointOnlyRing: true, temporalMode: "current-point",
    receipts: [await signedStageReceipt(prepared.next!)],
  });
  assert.equal(resumed.plan.draftHash, prepared.plan.draftHash, "topology is frozen once a receipt exists");
  assert.deepEqual(resumed.plan.steps.map((step) => step.stepId), ids);
}
const dlmmV1Pool: MimirBetaEligiblePool = {
  ...pumpswapV1Prepared.selectedPools![0]!, family: "meteora-dlmm", programId: address(String(METEORA_DLMM_PROGRAM_ID)),
  pool: addr(50), descriptorId: "fixture-dlmm-v1", descriptorHash: "d".repeat(64),
  baseVault: addr(51), quoteVault: addr(52), readPlan: {
    ...pumpswapV1Prepared.selectedPools![0]!.readPlan,
    descriptorId: "fixture-dlmm-v1", descriptorHash: "d".repeat(64), family: "meteora-dlmm",
    program: address(String(METEORA_DLMM_PROGRAM_ID)), pool: addr(50), baseVault: addr(51), quoteVault: addr(52),
    allAddresses: [addr(53)], auxiliary: [
      { role: "depth-bin-array", index: "0", derivedFrom: [], address: addr(53) },
    ],
  },
  creation: { ...pumpswapV1Prepared.selectedPools![0]!.creation, adapterType: 3, staticAccounts: [
    { role: "base-vault", address: addr(51) }, { role: "quote-vault", address: addr(52) },
    { role: "pool", address: addr(50) }, { role: "token2022-mint", address: addr(6) },
  ] },
};
const dlmmV1QuotePool: MimirBetaEligiblePool = { ...dlmmV1Pool, token2022Mint: addr(2),
  creation: { ...dlmmV1Pool.creation, token2022Mint: addr(2), staticAccounts: [
    ...dlmmV1Pool.creation.staticAccounts.slice(0, -1), { role: "token2022-mint", address: addr(2) },
  ] } };
for (const [side, pool] of [["base", dlmmV1Pool], ["quote", dlmmV1QuotePool]] as const) {
  const mono = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
    creationBoundary: { source: "pumpswap-v1", token2022Side: side },
    supportedAdapterVersionMasks: [0, 0, 0, 3], pools: [pool],
  });
  assert.equal(mono.selectedPools?.[0]!.creation.adapterType, 3);
  assert.equal(mono.selectedPools?.[0]!.creation.token2022Mint, side === "base" ? addr(6) : addr(2));
  assert.ok(mono.plan.steps.length > 0, `prepared DLMM V1 mono with Token-2022 on ${side}`);
}
{
  const prepared = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
    creationBoundary: { source: "pumpswap-v1", token2022Side: "base" }, supportedAdapterVersionMasks: [0, 0, 0, 3],
    pools: [{ ...dlmmV1Pool, minDepthTo50BpsNative: 1_001n }] });
  const stored = (value: bigint) => { const bytes = Buffer.alloc(16); bytes.writeBigUInt64LE(value);
    return prepared.next!.transaction.instructions.some((instruction) => Buffer.from(instruction.data).includes(bytes)); };
  assert.deepEqual([stored(500n), stored(900n)], [false, true]);
}
const mixedV1Boundary = { creationBoundary: { source: "pumpswap-v1" as const, token2022Side: "base" as const },
  supportedAdapterVersionMasks: [0, 0, 0, 3] };
const mixedV1Prepared = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
  ...mixedV1Boundary, pools: [pumpswapV1Prepared.selectedPools![0]!, dlmmV1Pool],
});
assert.deepEqual(mixedV1Prepared.selectedPools?.map((pool) => pool.creation.adapterType), [6, 3]);
assert.ok(mixedV1Prepared.plan.steps.length > 0, "prepared mixed PumpSwap V1 + DLMM V1 with bound metadata base");
{
  const point = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
    ...mixedV1Boundary, pools: [{ ...pumpswapV1Prepared.selectedPools![0]!, pointOnly: true }, dlmmV1Pool], simulatedPointOnlyRing: true,
    temporalMode: "current-point" });
  assert.ok(point.plan.steps.some((step) => step.stepId === "classic:activate"), "mixed point cohort prepares activation");
  const refresh = (n: number) => ({ programAddress: addr(9), data: new Uint8Array(1), accounts: Array.from({ length: n }, (_, k) => ({ address: addr(100 + k), isSigner: false, isWritable: false })) });
  const row = (index: number, adapterType: 3 | 6, metas: number, point = false) => ({ sourceConfig: addr(60 + index), sourceRing: addr(70 + index),
    sourceIndex: index, adapterType, adapterVersion: 1 as const, refresh: refresh(metas), ...(point ? { temporalMode: "current-point" as const } : {}) });
  const tag83 = await buildMimirBetaMixedPointSnapshotInstruction({ programId: addr(9), snapshot: addr(80), feedConfig: addr(81), registry: addr(82),
    sourcingPlan: addr(83), feedId: new Uint8Array(32).fill(1), maxObservationAgeSlots: 150, previousSnapshotRevision: 0n, nextSnapshotRevision: 1n,
    expectedSourceSetRevision: 1n, expectedPlanHash: new Uint8Array(32).fill(2),
    sources: [row(0, 6, 12, true), row(1, 3, 15)] });
  assert.deepEqual([tag83.data[0], tag83.data[92], tag83.data[95]], [83, 10, 0x83]);
  assert.equal(tag83.accounts.length, 5 + 2 * 2 + 3 + 5);
  assert.deepEqual(tag83.accounts.slice(-5).map((meta) => meta.address), [8, 11, 12, 13, 9].map((k) => addr(100 + k)));
}
const missingDlmmMintBinding: MimirBetaEligiblePool = { ...dlmmV1Pool,
  creation: { ...dlmmV1Pool.creation, staticAccounts: dlmmV1Pool.creation.staticAccounts.slice(0, -1) } };
await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9), {
  ...mixedV1Boundary, pools: [pumpswapV1Prepared.selectedPools![0]!, missingDlmmMintBinding],
}), code("PLAN_STALE"), "mixed creation rejects a DLMM binding without its bound Token-2022 mint account");
await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9), {
  creationBoundary: { source: "pumpswap-v1", token2022Side: "base", registryVersionMask: 1 },
}), code("PLAN_STALE"));
await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9), {
  creationBoundary: { source: "clmm-v1", token2022Side: "base", registryVersionMask: 1 },
}), code("PLAN_STALE"));
await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9), {
  supportedAdapterVersionMasks: [3],
}), code("PLAN_STALE"), "version mask 3 remains invalid for an adapter without V1 support");
await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9), {
  supportedAdapterVersionMasks: [0, 4],
}), code("PLAN_STALE"), "version mask bit 4 remains invalid");
await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9), {
  creationBoundary: { source: "clmm-v1", token2022Side: "base", otherMintOwner: MIMIR_BETA_TOKEN_2022_PROGRAM_ID },
}), code("ACCOUNT_OWNER_MISMATCH"));
await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9), {
  creationBoundary: { source: "clmm-v1", token2022Side: "base", token2022Owner: addr(48) },
}), code("ACCOUNT_OWNER_MISMATCH"));
await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9), {
  creationBoundary: { source: "classic", token2022Side: "base" },
}), code("ACCOUNT_OWNER_MISMATCH"));
await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9), {
  creationBoundary: { source: "clmm-v1", token2022Side: "base", malformedTlv: true },
}), code("TOKEN_2022_POLICY_UNSUPPORTED"));

const fusedSimulationCapture = { addresses: [] as Address[],
  accounts: [] as Array<{ owner: Address; executable: boolean; lamports: bigint; data: Uint8Array } | null> };
await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9), { simulatedRingLength: 784,
  malformedSimulatedRingTail: true }));
await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9), { simulatedRingLength: 784,
  simulatedRingAdapterType: 6 }));
await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9), { simulatedRingLength: 785 }), code("SIMULATION_FAILED"));
await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9), {
  simulationErr: { InstructionError: [8, { Custom: 33 }] },
}), (error: unknown) => error instanceof MimirBetaSimulationError && error.code === "SIMULATION_FAILED" &&
  error.rejection === "DISPERSION_TOO_WIDE" && error.customCode === 33 && error.instructionIndex === 8 &&
  error.programId === addr(10) && error.logs.length === 2);
{
  const mimir = "TYo5SEVfHyFzpjsbFVzNFKTnmLdBvdYjLxmnv32iQ9r", token = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
  const err = { InstructionError: [4, { Custom: 14 }] };
  const direct = mimirBetaSimulationFailure(err, [`Program ${mimir} invoke [1]`,
    `Program ${mimir} failed: custom program error: 0xe`], mimir);
  assert.equal(direct.programId, mimir);
  assert.equal(direct.rejection, "STALE_SNAPSHOT");
  const propagated = new MimirBetaSimulationError(mimirBetaSimulationFailure(err, [`Program ${mimir} invoke [1]`,
    `Program ${token} invoke [2]`, `Program ${token} failed: custom program error: 0xe`,
    `Program ${mimir} consumed 1000 of 1400000 compute units`, `Program ${mimir} failed: custom program error: 0xe`], mimir));
  assert.equal(propagated.programId, token);
  assert.equal(propagated.rejection, null);
  assert.equal(propagated.instructionIndex, 4);
  assert.equal(propagated.customCode, 14);
  assert.equal(propagated.message, "SIMULATION_FAILED:exact unsigned transaction simulation failed");
  assert.equal(propagated.logs.length, 5);
  assert.ok(Object.isFrozen(propagated));
  const earlier = mimirBetaSimulationFailure(err, [`Program ${token} invoke [1]`, `Program ${token} failed: custom program error: 0xe`,
    `Program ${mimir} invoke [1]`, `Program ${mimir} failed: custom program error: 0xe`], mimir);
  assert.equal(earlier.rejection, "STALE_SNAPSHOT");
  assert.equal(mimirBetaSimulationFailure(err, [], mimir).rejection, null);
}
{
  const mimir = "TYo5SEVfHyFzpjsbFVzNFKTnmLdBvdYjLxmnv32iQ9r", token = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
  const outer = "6Ckm2BrnXxsSjyG5b17kQQRjoECVrts92RKXVGT8XeqS";
  const fail = (program: string, code: number) => `Program ${program} failed: custom program error: 0x${code.toString(16)}`;
  const cases: Array<[number, string[], string | null, string | null]> = [
    [14, [`Program ${mimir} invoke [1]`, fail(mimir, 14)], mimir, "STALE_SNAPSHOT"],
    [14, [`Program ${token} invoke [1]`, fail(token, 14)], token, null],
    [14, [`Program ${mimir} invoke [1]`, `Program ${token} invoke [2]`, fail(token, 14), fail(mimir, 14)], token, null],
    [14, [`Program ${outer} invoke [1]`, `Program ${token} invoke [2]`, fail(token, 14), `Program ${outer} success`,
      `Program ${mimir} invoke [1]`, fail(mimir, 14)], mimir, "STALE_SNAPSHOT"],
    [14, [`Program ${outer} invoke [1]`, `Program ${token} invoke [2]`, fail(token, 14), `Program ${outer} success`,
      `Program ${mimir} invoke [1]`], null, null],
    [14, [], null, null],
    [15, [`Program ${mimir} invoke [1]`, fail(mimir, 14)], mimir, null],
    [15, [`Program ${outer} invoke [1]`, `Program ${mimir} invoke [2]`, fail(mimir, 14), `Program ${token} invoke [2]`,
      fail(token, 15), fail(outer, 15)], token, null],
  ];
  for (const [code, logs, programId, rejection] of cases) {
    const error = new MimirBetaSimulationError(mimirBetaSimulationFailure({ InstructionError: [4, { Custom: code }] }, logs, mimir));
    assert.equal(error.programId, programId);
    assert.equal(error.rejection, rejection);
    assert.equal(error.instructionIndex, 4);
    assert.equal(error.customCode, code);
    assert.ok(Object.isFrozen(error));
  }
}
const onePoolClassic = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
  simulationCapture: fusedSimulationCapture, simulatedRingLength: 544,
});
assert.equal(onePoolClassic.selectedPools?.[0]!.minLiquidityNative, 2n);
const liveCapacityPool = { ...onePoolClassic.selectedPools![0]!, minLiquidityNative: 43_167_377n,
  minDepthTo50BpsNative: 107_783n };
const classicCollateralTariff = computeMimirBetaTickerTariff(5n, common.ticker);
const canonicalCreatorCollateralAta = await deriveAssociatedTokenAddress(creator, addr(14), addr(42));
const absentCollateralCalls = { blockhash: 0, simulation: 0 };
const absentCollateral = await creationFixture(1, [creator], "classic", addr(9), {
  allowCollateralFunding: true, collateralAccountMissing: true, preparationCalls: absentCollateralCalls,
}).catch((error: unknown) => error);
assert.ok(absentCollateral instanceof MimirBetaCollateralRequiredError);
assert.equal(absentCollateral.code, "COLLATERAL_REQUIRED");
assert.equal(absentCollateral.authority, creator);
assert.equal(absentCollateral.mint, addr(42));
assert.equal(absentCollateral.tokenAccount, canonicalCreatorCollateralAta);
assert.equal(absentCollateral.decimals, 6);
assert.equal(absentCollateral.requiredAmountRaw, classicCollateralTariff);
assert.equal(absentCollateral.balanceRaw, 0n);
assert.equal(absentCollateral.shortfallRaw, classicCollateralTariff);
assert.equal(absentCollateral.accountMissing, true);
assert.equal(absentCollateral.observedSlot, 5n);
assert.match(absentCollateral.draftHash, /^[0-9a-f]{64}$/);
assert.ok(Object.isFrozen(absentCollateral));
assert.equal(absentCollateral.resolvedVariant, 0);
assert.equal(absentCollateral.feedId, await deriveMimirBetaClassicFeedId(absentCollateral.selectedPools![0]!.baseMint, absentCollateral.selectedPools![0]!.quoteMint, 0));
assert.ok(Object.isFrozen(absentCollateral.selectedPools) && Object.isFrozen(absentCollateral.selectedPools![0]));
assert.deepEqual(absentCollateralCalls, { blockhash: 0, simulation: 0 }, "missing ATA preflight stops before blockhash and simulation");
const lowCollateralCalls = { blockhash: 0, simulation: 0 };
const lowCollateral = await creationFixture(1, [creator], "classic", addr(9), {
  allowCollateralFunding: true, collateralBalanceRaw: 0n, preparationCalls: lowCollateralCalls,
}).catch((error: unknown) => error);
assert.ok(lowCollateral instanceof MimirBetaCollateralRequiredError);
assert.equal(lowCollateral.balanceRaw, 0n);
assert.equal(lowCollateral.shortfallRaw, classicCollateralTariff);
assert.equal(lowCollateral.accountMissing, false);
assert.deepEqual(lowCollateralCalls, { blockhash: 0, simulation: 0 });
await assert.rejects(async () => creationFixture(1, [creator], "classic", addr(9), {
  estimateFundingCosts: true,
}), code("INVALID_ARGUMENT"), "cost estimation requires explicit SOL-only funding opt-in");
await assert.rejects(async () => creationFixture(1, [creator], "classic", addr(9), { ticker: "q" }),
  code("ONE_CHAR_ALLOWANCE_REQUIRED"), "absent allowance PDA is a zero count");
await assert.rejects(async () => creationFixture(1, [creator], "classic", addr(9), { ticker: "Q", oneCharAllowanceRemaining: 0n,
  collateralAccountMissing: true }), code("ONE_CHAR_ALLOWANCE_REQUIRED"));
await assert.rejects(async () => creationFixture(1, [creator], "composite", addr(9), { ticker: "Q" }),
  code("ONE_CHAR_ALLOWANCE_REQUIRED"), "composite root ticker requires an allowance");
const oneChar = await creationFixture(1, [creator], "classic", addr(9), { ticker: "Q", oneCharAllowanceRemaining: 1n,
  collateralAccountMissing: true });
const [oneCharAllowancePda] = await deriveMimirOneCharAllowancePda(addr(10), creator);
const oneCharActivation = oneChar.next!.review.instructions.find((instruction) => fromBase64(instruction.dataBase64)[0] === 80)!;
assert.equal(oneCharActivation.accounts[9]!.address, oneCharAllowancePda);
assert.equal(oneCharActivation.accounts[9]!.isWritable, true);
assert.equal(oneChar.next!.step.expectedWrites.some((write) => write.effect === "token-burn"), false);
assert.equal(oneChar.next!.step.expectedWrites.some((write) => write.address === addr(4)), false);
assert.ok(oneChar.next!.step.expectedWrites.some((write) => write.address === oneCharAllowancePda && write.effect === "write" &&
  write.dataLengthAfter === 26 && write.discriminatorHex === "4d494d4952314348"));
function oneCharAllowanceData(bump: number, remaining: bigint, revision: bigint) {
  const data = new Uint8Array(26); data.set(utf8("MIMIR1CH")); data[8] = 1; data[9] = bump;
  putU64(data, 10, remaining); putU64(data, 18, revision); return data;
}
async function identityProbePoststate(assets: readonly Address[], payerBalance = 30_000_000n) {
  const accounts = new Map<Address, { owner: Address; executable: boolean; lamports: bigint; data: Uint8Array }>();
  const identityTotal = 9_044_640n * BigInt(assets.length);
  const payerDebit = identityTotal + 5_000n * BigInt(assets.length + 1);
  accounts.set(creator, { owner: MIMIR_BETA_SYSTEM_PROGRAM_ID, executable: false,
    lamports: payerBalance - payerDebit, data: new Uint8Array() });
  accounts.set(addr(12), { owner: MIMIR_BETA_MPL_CORE_PROGRAM_ID, executable: false, lamports: 10n, data: Uint8Array.of(1) });
  for (const identityAsset of assets) {
    const [agent] = await identityAdapter.deriveAgentAccount(identityAsset);
    accounts.set(identityAsset, { owner: MIMIR_BETA_MPL_CORE_PROGRAM_ID, executable: false,
      lamports: 2_947_680n, data: Uint8Array.of(1) });
    accounts.set(agent, { owner: addr(11), executable: false, lamports: 6_096_960n, data: new Uint8Array(748) });
  }
  return accounts;
}
const onePoolCostCapture = { rentReads: 0, feeMessages: [] as string[] };
const onePoolCostOverrides = await identityProbePoststate([asset]);
const onePoolCost = await creationFixture(1, [creator], "classic", addr(9), {
  allowCollateralFunding: true, estimateFundingCosts: true, collateralBalanceRaw: 0n,
  fundingPayerLamports: 30_000_000n, fundingCollateralLamports: 1_016_500n, simulationAccountOverrides: onePoolCostOverrides,
  fundingCostCapture: onePoolCostCapture, fundingCostRpc: { feeValues: [12_345n] },
}).catch((error: unknown) => error);
assert.ok(onePoolCost instanceof MimirBetaCollateralRequiredError);
assert.equal(onePoolCost.fundingCosts?.identityLamports, 9_044_640n,
  "identity probe sums observed asset and agent account deltas, including Core protocol charge");
assert.equal(onePoolCost.fundingCosts?.networkFeeLamports, 12_345n, "message fee is not a fixed 5000-lamport assumption");
assert.equal(onePoolCost.fundingCosts?.protocolFeeLamports, 0n);
assert.equal(onePoolCost.fundingCosts?.totalLamports,
  onePoolCost.fundingCosts!.identityLamports + onePoolCost.fundingCosts!.accountRentLamports + 12_345n);
assert.equal(onePoolCost.fundingCosts?.observedSlot, 5n);
assert.ok(Object.isFrozen(onePoolCost.fundingCosts));
assert.ok(onePoolCost.fundingCosts!.accountRentLamports > 0n);
assert.ok(onePoolCost.fundingCosts!.accountRentLamports >= 1_128n * 100n, "fused Classic reserves transient proposal rent");
assert.equal(onePoolCostCapture.rentReads, 1, "rent sysvar is read once per estimate");
assert.equal(onePoolCostCapture.feeMessages.length, 1);
const missingOnePoolCostCapture = { rentReads: 0, feeMessages: [] as string[] };
const missingOnePoolCost = await creationFixture(1, [creator], "classic", addr(9), {
  allowCollateralFunding: true, estimateFundingCosts: true, collateralAccountMissing: true, collateralBalanceRaw: 0n,
  fundingPayerLamports: 30_000_000n, simulationAccountOverrides: await identityProbePoststate([asset]),
  fundingCostCapture: missingOnePoolCostCapture, fundingCostRpc: { feeValues: [12_345n] },
}).catch((error: unknown) => error);
assert.ok(missingOnePoolCost instanceof MimirBetaCollateralRequiredError);
assert.equal(missingOnePoolCost.code, "COLLATERAL_REQUIRED");
assert.equal(missingOnePoolCost.accountMissing, true);
assert.ok(missingOnePoolCost.fundingCosts!.totalLamports > 0n);
assert.equal(missingOnePoolCost.fundingCosts!.accountRentLamports, onePoolCost.fundingCosts!.accountRentLamports,
  "preceding swap owns canonical COLA ATA rent");
assert.equal(missingOnePoolCost.fundingCosts!.totalLamports, onePoolCost.fundingCosts!.totalLamports,
  "remaining Classic reserve matches the otherwise identical empty ATA");
await assert.rejects(async () => creationFixture(1, [creator], "classic", addr(9), {
  allowCollateralFunding: true, estimateFundingCosts: true, collateralBalanceRaw: 0n,
  fundingCostRpc: { missingFee: true },
}), code("CREATION_CONTEXT_REQUIRED"), "missing cost RPC fails closed");
await assert.rejects(async () => creationFixture(1, [creator], "classic", addr(9), {
  allowCollateralFunding: true, estimateFundingCosts: true, collateralBalanceRaw: 0n,
  fundingPayerLamports: 30_000_000n, simulationAccountOverrides: await identityProbePoststate([asset]),
  fundingCostRpc: { feeValues: [null] },
}), code("RPC_CONTEXT_MISMATCH"), "malformed fee response fails closed");
await assert.rejects(async () => creationFixture(1, [creator], "classic", addr(9), {
  allowCollateralFunding: true, estimateFundingCosts: true, collateralBalanceRaw: 0n,
  fundingPayerLamports: 30_000_000n, simulationAccountOverrides: await identityProbePoststate([asset]),
  fundingCostRpc: { feeValues: [(1n << 64n) - 1n] },
}), code("RPC_CONTEXT_MISMATCH"), "aggregate reserve overflow fails closed");
const noncanonicalMissing = await creationFixture(1, [creator], "classic", addr(9), {
  allowCollateralFunding: true, collateralAccountMissing: true, collateralAccountAddress: addr(4),
}).catch((error: unknown) => error);
assert.ok(noncanonicalMissing instanceof MimirBetaError);
assert.equal(noncanonicalMissing.code, "PDA_MISMATCH", "only canonical ATA absence is eligible for funding preflight");
for (const malformedCollateral of [
  { collateralDataLength: 164 },
  { collateralAuthorityOverride: addr(55) },
  { collateralMintOverride: addr(56) },
  { collateralTokenProgramOwner: addr(57) },
]) {
  await assert.rejects(() => creationFixture(1, [creator], "classic", addr(9), {
    allowCollateralFunding: true, ...malformedCollateral,
  }), (error: unknown) => error instanceof MimirBetaError &&
    (error.code === "ACCOUNT_MALFORMED" || error.code === "ACCOUNT_OWNER_MISMATCH"));
}
await assert.rejects(() => creationFixture(1, [creator], "classic", addr(9), {
  collateralAccountMissing: true,
}), code("CREATION_CONTEXT_REQUIRED"), "default missing-account behavior is unchanged");
const defaultLowBalanceCalls = { blockhash: 0, simulation: 0 };
const defaultLowBalance = await creationFixture(1, [creator], "classic", addr(9), {
  collateralBalanceRaw: 0n, preparationCalls: defaultLowBalanceCalls,
}).catch((error: unknown) => error);
assert.ok(defaultLowBalance instanceof MimirBetaError);
assert.equal(defaultLowBalance.code, "SIMULATION_FAILED", "default low balance keeps existing prepareReview validation");
assert.deepEqual(defaultLowBalanceCalls, { blockhash: 1, simulation: 0 },
  "default low balance keeps the existing prepareReview burn check");
const existingN2Pools: readonly MimirBetaEligiblePool[] = [liveCapacityPool, {
  ...liveCapacityPool, pool: addr(71), baseVault: addr(72), quoteVault: addr(73), descriptorId: "existing-source-1",
  descriptorHash: "d".repeat(64), canonicalPairKey: "existing-source-1", readPlan: { ...liveCapacityPool.readPlan,
    pool: addr(71), descriptorId: "existing-source-1", descriptorHash: "d".repeat(64), allAddresses: [addr(71)],
    auxiliary: [], planHash: "e".repeat(64) }, creation: { ...liveCapacityPool.creation,
      staticAccounts: [{ role: "base-vault", address: addr(72) }, { role: "quote-vault", address: addr(73) },
        { role: "pool", address: addr(71) }] }, evidenceHash: "f".repeat(64),
}];
const occupiedComponentPreflightCalls = { blockhash: 0, simulation: 0 };
const occupiedComponentPreflight = await creationFixture(1, [creator], "composite", addr(9), {
  componentCount: 2, compositeCreateClassicPool: liveCapacityPool,
  allowCollateralFunding: true, collateralAccountMissing: true, preparationCalls: occupiedComponentPreflightCalls,
}).catch((error: unknown) => error);
assert.ok(occupiedComponentPreflight instanceof MimirBetaCollateralRequiredError);
assert.equal(occupiedComponentPreflight.requiredAmountRaw, 2n * classicCollateralTariff,
  "only the missing Classic activation and Composite root are charged; occupied component is excluded");
assert.deepEqual(occupiedComponentPreflightCalls, { blockhash: 0, simulation: 0 });
const inlineVariant = async (variant?: number) => creationFixture(1, [creator], "composite", addr(9), {
  componentCount: 2, compositeCreateClassicPool: liveCapacityPool, allowCollateralFunding: true, collateralAccountMissing: true,
  ...(variant !== undefined ? { compositeCreateClassicVariant: variant } : {}) }).catch((error: unknown) => error as MimirBetaCollateralRequiredError);
const [inlineV0, inlineExplicitV0, inlineV7] = await Promise.all([inlineVariant(), inlineVariant(0), inlineVariant(7)]);
assert.ok(inlineV7 instanceof MimirBetaCollateralRequiredError, String(inlineV7));
assert.equal(inlineExplicitV0.draftHash, inlineV0.draftHash, "explicit v0 inline Classic keeps legacy draft bytes");
assert.notEqual(inlineV7.draftHash, inlineV0.draftHash, "nonzero inline Classic variant is committed");
assert.equal(inlineV7.selectedPools?.length, 1);
const existingCompositeCostCapture = { rentReads: 0, feeMessages: [] as string[] };
const existingCompositeCost = await creationFixture(1, [creator], "composite", addr(9), {
  componentCount: 2, allowCollateralFunding: true, estimateFundingCosts: true, collateralBalanceRaw: 0n,
  fundingPayerLamports: 30_000_000n, fundingCollateralLamports: 1_016_500n,
  simulationAccountOverrides: await identityProbePoststate([asset]),
  fundingCostCapture: existingCompositeCostCapture,
}).catch((error: unknown) => error);
assert.ok(existingCompositeCost instanceof MimirBetaCollateralRequiredError);
assert.equal(existingCompositeCost.fundingCosts?.identityLamports, 9_044_640n,
  "already existing component identities are excluded from the remaining identity probe");
assert.equal(existingCompositeCost.fundingCosts?.protocolFeeLamports, 40_001_000n,
  "N2 pays 8m to each current owner, 7m/component plus 10m to Treasury, and one 1k root refresh");
assert.ok(existingCompositeCost.fundingCosts!.accountRentLamports >= 460n * 100n, "Composite display-name metadata rent has one accounting owner");
const missingExistingCompositeCost = await creationFixture(1, [creator], "composite", addr(9), {
  componentCount: 2, allowCollateralFunding: true, estimateFundingCosts: true, collateralAccountMissing: true,
  collateralBalanceRaw: 0n, fundingPayerLamports: 30_000_000n,
  simulationAccountOverrides: await identityProbePoststate([asset]),
}).catch((error: unknown) => error);
assert.ok(missingExistingCompositeCost instanceof MimirBetaCollateralRequiredError);
assert.equal(missingExistingCompositeCost.code, "COLLATERAL_REQUIRED");
assert.equal(missingExistingCompositeCost.accountMissing, true);
assert.ok(missingExistingCompositeCost.fundingCosts!.totalLamports > 0n);
assert.equal(missingExistingCompositeCost.fundingCosts!.accountRentLamports,
  existingCompositeCost.fundingCosts!.accountRentLamports, "preceding swap owns canonical COLA ATA rent");
assert.equal(missingExistingCompositeCost.fundingCosts!.totalLamports, existingCompositeCost.fundingCosts!.totalLamports,
  "remaining Composite reserve matches the otherwise identical empty ATA");
const missingCompositeCostCapture = { rentReads: 0, feeMessages: [] as string[], blockhashCalls: 0 };
const missingCompositeCost = await creationFixture(1, [creator], "composite", addr(9), {
  componentCount: 2, compositeCreateClassicPool: liveCapacityPool,
  allowCollateralFunding: true, estimateFundingCosts: true, collateralBalanceRaw: 0n,
  fundingPayerLamports: 40_000_000n, simulationAccountOverrides: await identityProbePoststate([asset, addr(50)], 40_000_000n),
  fundingCostCapture: missingCompositeCostCapture,
}).catch((error: unknown) => error);
assert.ok(missingCompositeCost instanceof MimirBetaCollateralRequiredError,
  missingCompositeCost instanceof Error ? `${missingCompositeCost.name}: ${missingCompositeCost.message}` : String(missingCompositeCost));
assert.equal(missingCompositeCost.fundingCosts?.identityLamports, 2n * 9_044_640n,
  "both remaining Composite and missing Classic identities are simulated together");
assert.equal(missingCompositeCost.fundingCosts?.protocolFeeLamports, 32_001_000n,
  "N2 activation pays the one existing owner, Treasury, and one root refresh; same-journey Classic has no exemption");
assert.ok(missingCompositeCost.fundingCosts!.accountRentLamports >= 1_128n * 100n, "missing Classic reserves transient proposal rent");
assert.equal(missingCompositeCostCapture.blockhashCalls, 1, "identity probe and step fee messages share one finalized blockhash");
const renewalPools = Array.from({ length: 5 }, (_, index): MimirBetaEligiblePool => ({
  ...liveCapacityPool, pool: addr(70 + index), baseVault: addr(80 + index), quoteVault: addr(90 + index),
  descriptorId: `renewal-${index}`, descriptorHash: (index + 1).toString(16).padStart(64, "0"),
  canonicalPairKey: `renewal-${index}`, evidenceHash: (index + 11).toString(16).padStart(64, "0"),
  readPlan: { ...liveCapacityPool.readPlan, pool: addr(70 + index), descriptorId: `renewal-${index}`,
    descriptorHash: (index + 1).toString(16).padStart(64, "0"), allAddresses: [addr(70 + index)],
    auxiliary: [], planHash: (index + 21).toString(16).padStart(64, "0") },
  creation: { ...liveCapacityPool.creation, staticAccounts: [
    { role: "base-vault", address: addr(80 + index) }, { role: "quote-vault", address: addr(90 + index) },
    { role: "pool", address: addr(70 + index) },
  ] },
}));
const fivePoolCostCapture = { rentReads: 0, feeMessages: [] as string[] };
const fivePoolCostFees = Array.from({ length: 12 }, (_, index) => BigInt(20_001 + index * 113));
const fivePoolCost = await creationFixture(1, [creator], "classic", addr(9), {
  pools: renewalPools, allowCollateralFunding: true, estimateFundingCosts: true, collateralBalanceRaw: 0n,
  fundingPayerLamports: 30_000_000n, simulationAccountOverrides: await identityProbePoststate([asset]),
  fundingCostCapture: fivePoolCostCapture, fundingCostRpc: { feeValues: fivePoolCostFees },
}).catch((error: unknown) => error);
assert.ok(fivePoolCost instanceof MimirBetaCollateralRequiredError);
assert.ok(fivePoolCost.fundingCosts!.accountRentLamports >= 2_696n * 100n, "five-pool Classic reserves its proposal allocation");
assert.ok(fivePoolCostCapture.feeMessages.length > 1, "remaining five-pool packets are quoted independently");
assert.equal(fivePoolCost.fundingCosts?.networkFeeLamports,
  fivePoolCostFees.slice(0, fivePoolCostCapture.feeMessages.length).reduce((sum, fee) => sum + fee, 0n));
for (let count = 1; count <= 5; count += 1) {
  const calls = { count: 0 };
  const pools = renewalPools.slice(0, count);
  const prior = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
    pools, freshEvidenceSlot: 20n, preserveDraftPoolEvidence: true, revalidationCalls: calls,
  });
  const renewed = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
    pools, freshEvidenceSlot: 21n, preserveDraftPoolEvidence: true, revalidationCalls: calls,
  });
  assert.equal(calls.count, 2, `Classic N=${count} revalidates both preparations`);
  assert.equal(renewed.canonicalDraftJson, prior.canonicalDraftJson);
  assert.equal(renewed.draftHash, prior.draftHash);
  assert.deepEqual(renewed.selectedPools, pools);
  assert.deepEqual(renewed.next!.review.instructions, prior.next!.review.instructions);
  assert.deepEqual(renewed.next!.step.expectedWrites, prior.next!.step.expectedWrites);
}
const floorDriftPrior = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
  pools: renewalPools.slice(0, 2), freshEvidenceSlot: 20n, freshFloorDrift: true, preserveDraftPoolEvidence: true,
});
const floorDriftRenewed = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
  pools: renewalPools.slice(0, 2), freshEvidenceSlot: 21n, freshFloorDrift: true, preserveDraftPoolEvidence: true,
});
assert.equal(floorDriftRenewed.draftHash, floorDriftPrior.draftHash);
assert.deepEqual(floorDriftRenewed.next!.review.instructions, floorDriftPrior.next!.review.instructions);
assert.deepEqual(floorDriftRenewed.selectedPools, renewalPools.slice(0, 2));
const defaultRenewalPrior = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
  pools: renewalPools.slice(0, 2), freshEvidenceSlot: 20n,
});
const defaultRenewalNext = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
  pools: renewalPools.slice(0, 2), freshEvidenceSlot: 21n, preserveDraftPoolEvidence: false,
});
assert.notEqual(defaultRenewalNext.draftHash, defaultRenewalPrior.draftHash,
  "omitted/false keeps fresh observation evidence in the draft");
const existingSentinelWire = { value: null as string | null };
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), { componentCount: 2,
  existingSentinelPools: existingN2Pools, compositeCreateClassicPool: { ...liveCapacityPool, baseMint: addr(74) },
  missingExistingDiscovery: true }), code("PLAN_STALE"));
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), { componentCount: 2,
  existingSentinelPools: existingN2Pools, compositeCreateClassicPool: { ...liveCapacityPool, baseMint: addr(74) },
  existingSentinelHeaderMismatch: true }), code("PLAN_STALE"));
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), { componentCount: 2,
  existingSentinelPools: existingN2Pools, compositeCreateClassicPool: { ...liveCapacityPool, baseMint: addr(74) },
  useExistingSentinelConversion: true, simulationWire: existingSentinelWire,
  supportedAdapterVersionMasks: [0, 3, 0, 0, 0, 0, 3, 0] }), /captured activation simulation/);
const existingSentinelInstructions = decodeMimirInstructions(existingSentinelWire.value!);
assert.deepEqual(existingSentinelInstructions.map(({ data }) => data[0]), [78, 78, 80, 77, 82],
  "ordinary existing N=2 sentinel closure is accepted before the packet-sized fresh Classic prefix");
const driftQueries: string[] = []; const driftCalls = { query: "", maxPools: 0, maxInFlight: 0 };
const driftWire = { value: null as string | null };
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), { componentCount: 2,
  existingSentinelPools: existingN2Pools, compositeCreateClassicPool: { ...liveCapacityPool, baseMint: addr(74) },
  useExistingSentinelConversion: true, simulationWire: driftWire, discoveryQueries: driftQueries, discoveryCalls: driftCalls,
  blankDiscoveryWinner: { ...existingN2Pools[0]!, pool: addr(299) },
  supportedAdapterVersionMasks: [0, 3, 0, 0, 0, 0, 3, 0] }), /captured activation simulation/,
"a drifted blank-query winner does not displace the bound existing sources");
assert.deepEqual(decodeMimirInstructions(driftWire.value!), existingSentinelInstructions);
assert.ok(driftQueries.length >= existingN2Pools.length && !driftQueries.includes(""), "existing closures never issue blank lookups");
assert.deepEqual(driftQueries.slice(0, existingN2Pools.length), existingN2Pools.map(({ pool }) => pool),
  "each bound source is looked up by its exact address in source-index order");
assert.equal(driftCalls.maxPools, 1);
assert.equal(driftCalls.maxInFlight, 1, "exact source searches are serial");
const exactBase = { componentCount: 2 as const, existingSentinelPools: existingN2Pools,
  compositeCreateClassicPool: { ...liveCapacityPool, baseMint: addr(74) } };
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), { ...exactBase,
  exactDiscoveryError: new MimirBetaError("NO_ELIGIBLE_POOLS", "no pools") }),
(error: unknown) => error instanceof MimirBetaError && error.code === "PLAN_STALE" &&
  error.message.includes("existing source 0 has no unique exact discovered pool"));
for (const passthrough of [new MimirBetaError("RPC_CONTEXT_MISMATCH", "context"), new Error("discovery busy")]) {
  await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), { ...exactBase, exactDiscoveryError: passthrough }),
    (error: unknown) => error === passthrough, "busy/network/context failures keep their identity");
}
for (const substitute of [
  (pool: MimirBetaEligiblePool) => ({ ...pool, pool: addr(298) }),
  (pool: MimirBetaEligiblePool) => ({ ...pool, programId: addr(297) }),
  (pool: MimirBetaEligiblePool) => ({ ...pool, quoteVault: addr(296) }),
  (pool: MimirBetaEligiblePool) => ({ ...pool, creation: { ...pool.creation, adapterType: 1 as const } }),
  (pool: MimirBetaEligiblePool) => ({ ...pool, creation: { ...pool.creation, vaultAuthority: addr(295) } }),
  (pool: MimirBetaEligiblePool) => ({ ...pool, eligibility: "ineligible" }) as unknown as MimirBetaEligiblePool,
]) {
  await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), { ...exactBase, exactDiscoverySubstitute: substitute }),
    code("PLAN_STALE"), "a substituted exact-search result is never accepted");
}
const freshConversionWire = { value: null as string | null };
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), { componentCount: 2,
  existingSentinelPools: existingN2Pools, compositeCreateClassicPool: { ...liveCapacityPool, baseMint: addr(74) },
  useFreshClassicConversion: true, simulationWire: freshConversionWire }), /captured activation simulation/);
const staleAtomicWire = { value: null as string | null };
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), { componentCount: 2,
  existingSentinelPools: existingN2Pools, compositeCreateClassicPool: { ...liveCapacityPool, baseMint: addr(74) },
  existingAtomicStale: true, simulationWire: staleAtomicWire }), /captured activation simulation/);
const staleAtomicTags = decodeMimirInstructions(staleAtomicWire.value!).map(({ data }) => data[0]);
assert.ok(staleAtomicTags.includes(77));
const staleOrdinaryFeed = await deriveMimirBetaClassicFeedId(existingN2Pools[0]!.baseMint, existingN2Pools[0]!.quoteMint);
const staleOrdinarySnapshot = (await deriveMimirBetaFeedPdas({ programId: addr(10), feedId: staleOrdinaryFeed })).snapshot[0];
assert.equal(decodeMimirInstructions(staleAtomicWire.value!).some(({ data, accounts }) =>
  data[0] === 82 && accounts[0] === staleOrdinarySnapshot), false,
"stale ordinary root input does not rewrite its unconsumed snapshot; a new child may still initialize its own snapshot");
const liveCapacityClassic = await creationFixture(1, [governanceAuthority], "classic", addr(9), { pools: [liveCapacityPool] });
assert.equal(liveCapacityPool.minLiquidityNative, 43_167_377n, "input evidence is not mutated");
const cpmmProgram = addr(61); const cpmmPoolAddress = addr(62);
const [cpmmObservation] = await deriveMimirBetaPda({ programId: cpmmProgram, seed: "observation",
  values: [addressBytes(cpmmPoolAddress)] });
const cpmmPool: MimirBetaEligiblePool = { ...liveCapacityPool, family: "raydium-cpmm", programId: cpmmProgram,
  pool: cpmmPoolAddress, descriptorId: "cpmm-actual-tail", canonicalPairKey: "cpmm-actual-tail",
  creation: { ...liveCapacityPool.creation, adapterType: 2, bindingVariant: "direct",
    staticAccounts: [{ role: "base-vault", address: addr(32) }, { role: "quote-vault", address: addr(33) },
      { role: "pool", address: cpmmPoolAddress }, { role: "amm-config", address: addr(34) }],
    observationState: cpmmObservation } };
const cpmmWire = { value: null as string | null };
await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9),
  { pools: [cpmmPool], simulationWire: cpmmWire }), /captured activation simulation/);
const cpmmRefresh = decodeMimirInstructions(cpmmWire.value!).find(({ data }) => data[0] === 77)!;
assert.deepEqual(cpmmRefresh.accounts.slice(-5, -1),
  cpmmPool.creation.staticAccounts.map(({ address }) => address),
  "prepareSimpleFeed CPMM AtomicLite tag77 uses exactly four canonical static roles");
const existingCpmmFeedId = await deriveMimirBetaClassicFeedId(cpmmPool.baseMint, cpmmPool.quoteMint);
const [existingCpmmSourceConfig] = await deriveMimirBetaPda({ programId: addr(10), seed: "source_config",
  values: [addressBytes(existingCpmmFeedId), Uint8Array.of(0)] });
const existingCpmmWire = { value: null as string | null };
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), { componentCount: 2,
  existingSentinelPools: [cpmmPool], existingAtomicStale: true, slot: 1000n, simulationWire: existingCpmmWire,
}), /captured activation simulation/);
const existingCpmmRefresh = decodeMimirInstructions(existingCpmmWire.value!).find(({ data, accounts }) =>
  data[0] === 77 && accounts[2] === existingCpmmSourceConfig);
assert.ok(existingCpmmRefresh, "existing unauthenticated CPMM refresh instruction is present");
assert.equal(existingCpmmRefresh.accounts.length, 11);
assert.deepEqual(existingCpmmRefresh.accounts.slice(-5, -1),
  cpmmPool.creation.staticAccounts.map(({ address }) => address),
  "existing unauthenticated CPMM refresh keeps four canonical static roles and no observation");
const existingAuthenticatedCpmmWire = { value: null as string | null };
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), { componentCount: 2,
  existingSentinelPools: [cpmmPool], existingAtomicStale: true, existingAuthenticated: true, slot: 1000n,
  simulationWire: existingAuthenticatedCpmmWire,
}), /captured activation simulation/);
const existingAuthenticatedCpmmRefresh = decodeMimirInstructions(existingAuthenticatedCpmmWire.value!).find(({ data, accounts }) =>
  data[0] === 77 && accounts[2] === existingCpmmSourceConfig);
assert.ok(existingAuthenticatedCpmmRefresh, "existing authenticated CPMM refresh instruction is present");
assert.equal(existingAuthenticatedCpmmRefresh.accounts.length, 12);
assert.deepEqual(existingAuthenticatedCpmmRefresh.accounts.slice(-6, -1),
  [...cpmmPool.creation.staticAccounts.map(({ address }) => address), cpmmObservation],
  "existing authenticated CPMM refresh keeps four canonical static roles plus observation");
assert.equal(existingAuthenticatedCpmmRefresh.accounts[2], existingCpmmRefresh.accounts[2],
  "both readiness branches refresh the same CPMM source identity");
assert.deepEqual(liveCapacityClassic.selectedPools!.map(({ minLiquidityNative, minDepthTo50BpsNative }) =>
  ({ minLiquidityNative, minDepthTo50BpsNative })), [{ minLiquidityNative: 43_167_378n, minDepthTo50BpsNative: 107_783n }],
"selected revalidation evidence remains raw");
const liveCapacityAppend = fromBase64(liveCapacityClassic.next!.review.instructions[3]!.dataBase64);
assert.deepEqual([...liveCapacityAppend.subarray(0, 2)], [78, 1]);
assert.equal(readU128(liveCapacityAppend, 57), 38_850_640n);
assert.equal(readU128(liveCapacityAppend, 73), 97_004n);
await provePreparedNext(onePoolClassic);
assert.deepEqual(onePoolClassic.plan.steps.map((step) => ({ id: step.stepId, ordinal: step.ordinal,
  prerequisites: step.prerequisiteStepIds, signers: step.requiredSigners })), [
  { id: "classic:activate", ordinal: 0, prerequisites: [], signers: [creator, asset] },
]);
assert.equal(onePoolClassic.next!.transaction.instructions.length, 7);
assert.equal(onePoolClassic.next!.transaction.packet.instructionCount, 7);
assert.equal(onePoolClassic.next!.transaction.packet.signatureCount, 2);
const onePoolRingWrite = onePoolClassic.next!.step.expectedWrites.find((write) => write.description.includes("ready source ring"))!;
assert.equal(onePoolRingWrite.dataLengthAfter, 544);
assert.equal(onePoolRingWrite.proof.kind === "account" && onePoolRingWrite.proof.after.exists
  ? onePoolRingWrite.proof.after.data.length : null, 544);
assert.equal(onePoolRingWrite.proof.kind === "account" && onePoolRingWrite.proof.after.exists
  ? onePoolRingWrite.proof.after.lamports : null, 1n);
assert.equal(onePoolClassic.next!.step.expectedWrites.find((write) => write.description.includes("ready Atomic-Lite snapshot"))
  ?.dataLengthAfter, 512, "544-byte temporal ring does not change the normal spot READY snapshot");
const spotOnlyDammClassic = await creationFixture(1, [governanceAuthority], "classic", addr(9));
assert.equal(spotOnlyDammClassic.next!.step.expectedWrites.find((write) => write.description.includes("ready source ring"))
  ?.dataLengthAfter, 544, "nonqualified DAMM remains price-of-now at 544 bytes");
assert.deepEqual(onePoolClassic.next!.transaction.requiredSigners, [creator, asset]);
const fusedData = onePoolClassic.next!.review.instructions.map((instruction) => fromBase64(instruction.dataBase64));
assert.deepEqual([...fusedData[2]!.subarray(0, 2)], [78, 2]);
assert.deepEqual([...fusedData[3]!.subarray(0, 2)], [78, 1]);
assert.deepEqual([...fusedData[4]!], [80, 5, 77, 73, 77, 73, 82, 0]);
assert.equal(fusedData[5]![0], 77); assert.equal(fusedData[6]![0], 82);
assert.equal(onePoolClassic.plan.ticker, common.ticker); assert.equal(onePoolClassic.next!.review.ticker, common.ticker);
assert.equal(onePoolClassic.next!.review.instructions[2]!.accounts.length, 7);
const fusedActivationAccounts = onePoolClassic.next!.review.instructions[4]!.accounts.map(({ address }) => address);
assert.deepEqual(fusedActivationAccounts.slice(9, 12), [addr(4), addr(42), addr(14)]);
const [expectedAgent] = await identityAdapter.deriveAgentAccount(asset);
const [expectedRoot] = await identityAdapter.deriveRootConfig();
assert.deepEqual(fusedActivationAccounts.slice(-4), [expectedAgent, expectedRoot, addr(12), asset]);
const fusedBurn = onePoolClassic.next!.step.expectedWrites.filter((write) => write.proof.kind === "spl-token-burn-checked");
assert.equal(fusedBurn.length, 1);
assert.equal(fusedBurn[0]!.proof.kind === "spl-token-burn-checked" ? fusedBurn[0]!.proof.outerInstructionIndex : -1, 4);
const onePoolProposal = JSON.parse(onePoolClassic.canonicalDraftJson).proposal as Address;
assert.equal(onePoolClassic.next!.step.expectedWrites.some((write) => write.address === onePoolProposal), false,
  "transient proposal is excluded from net final writes");
const proposalTombstone = { owner: MIMIR_BETA_SYSTEM_PROGRAM_ID, executable: false, lamports: 0n, data: new Uint8Array() };
const tombstonePrepared = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
  simulationAccountOverrides: new Map([[onePoolProposal, proposalTombstone]]),
});
assert.ok(tombstonePrepared.next, "an exact Agave closed-account tombstone completes fused preparation");
for (const invalid of [
  { ...proposalTombstone, lamports: 1n },
  { ...proposalTombstone, owner: addr(99) },
  { ...proposalTombstone, data: Uint8Array.of(1) },
  { ...proposalTombstone, executable: true },
]) {
  await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9), {
    simulationAccountOverrides: new Map([[onePoolProposal, invalid]]),
  }), (error: unknown) => error instanceof MimirBetaError && error.code === "SIMULATION_FAILED" &&
    error.message.includes("transient proposal must be absent"));
}
const classicCollateralLock = onePoolClassic.next!.step.expectedWrites.find((write) => write.description === "create collateral lock")!;
const onePoolReceipt = await signedStageReceipt(onePoolClassic.next!);
const onePoolSignatureBytes = Uint8Array.from(bs58.decode(onePoolReceipt.signature));
const onePoolSignedBytes = onePoolClassic.next!.transaction.serializedTransaction.slice();
onePoolSignedBytes.set(onePoolSignatureBytes, onePoolClassic.next!.transaction.serializedMessage.length);
onePoolSignedBytes.set(new Uint8Array(64).fill(113), onePoolClassic.next!.transaction.serializedMessage.length + 64);
const onePoolMessage = getCompiledTransactionMessageDecoder().decode(onePoolClassic.next!.transaction.serializedMessage);
assert.equal(onePoolMessage.version, 1);
if (onePoolMessage.version !== 1) throw new Error("expected TxV1");
const onePoolAccountProofs = new Map(onePoolClassic.next!.step.expectedWrites.flatMap((write) =>
  write.proof.kind === "account" ? [[write.address, write.proof] as const] : []));
const onePoolPreBalances = onePoolMessage.staticAccounts.map((address, index) => index === 0 ? 100n : onePoolAccountProofs.get(address)?.before.lamports ?? 10n);
const onePoolPostBalances = onePoolMessage.staticAccounts.map((address, index) => {
  const after = onePoolAccountProofs.get(address)?.after;
  return after ? after.exists ? after.lamports : 0n : onePoolPreBalances[index]!;
});
const nonPayerDelta = onePoolPostBalances.slice(1).reduce((sum, balance, index) =>
  sum + balance - onePoolPreBalances[index + 1]!, 0n);
onePoolPostBalances[0] = onePoolPreBalances[0]! - nonPayerDelta - 1n;
const onePoolBurn = fusedBurn[0]!.proof;
if (onePoolBurn.kind !== "spl-token-burn-checked") throw new Error("expected fused BurnChecked proof");
const onePoolBurnData = new Uint8Array(10); onePoolBurnData[0] = 15;
putU64(onePoolBurnData, 1, onePoolBurn.amountRaw); onePoolBurnData[9] = onePoolBurn.decimals;
const onePoolCoreProofs = ["mpl-core-asset-v1", "mpl-core-collection-v1"].map((codec) => [...onePoolAccountProofs].find(([, proof]) =>
  proof.after.exists && proof.after.data.kind === "sdk-codec" && proof.after.data.codec === codec)!);
const onePoolCoreAccounts = onePoolCoreProofs.map(([address]) => onePoolMessage.staticAccounts.indexOf(address));
const onePoolCoreProgramIndex = onePoolMessage.staticAccounts.indexOf((onePoolCoreProofs[0]![1].after as { owner: Address }).owner);
const onePoolFinalizedOf = (signature: string, signedBytes: Uint8Array) => decodeMimirBetaFinalizedTransactionResponse(signature, {
  slot: Number(compositeFinalizedSlot), blockTime: Number(compositeFinalizedBlockTime), version: 1,
  transaction: [base64(signedBytes), "base64"], meta: {
    err: null, fee: 1, preBalances: onePoolPreBalances.map(Number), postBalances: onePoolPostBalances.map(Number),
    preTokenBalances: [{ accountIndex: onePoolMessage.staticAccounts.indexOf(onePoolBurn.sourceTokenAccount), mint: onePoolBurn.mint,
      owner: onePoolBurn.authority, programId: onePoolBurn.tokenProgram,
      uiTokenAmount: { amount: "10", decimals: onePoolBurn.decimals } }],
    postTokenBalances: [{ accountIndex: onePoolMessage.staticAccounts.indexOf(onePoolBurn.sourceTokenAccount), mint: onePoolBurn.mint,
      owner: onePoolBurn.authority, programId: onePoolBurn.tokenProgram,
      uiTokenAmount: { amount: "9", decimals: onePoolBurn.decimals } }],
    loadedAddresses: { writable: [], readonly: [] }, innerInstructions: [{ index: onePoolBurn.outerInstructionIndex,
      instructions: [{ programIdIndex: onePoolMessage.staticAccounts.indexOf(onePoolBurn.tokenProgram),
        accounts: [onePoolMessage.staticAccounts.indexOf(onePoolBurn.sourceTokenAccount),
          onePoolMessage.staticAccounts.indexOf(onePoolBurn.mint), onePoolMessage.staticAccounts.indexOf(onePoolBurn.authority)],
        data: bs58.encode(onePoolBurnData) }] }, { index: 0, instructions: [{ programIdIndex: onePoolCoreProgramIndex,
        accounts: onePoolCoreAccounts, data: bs58.encode(Uint8Array.of(20)) }] }],
  },
});
const onePoolFinalized = onePoolFinalizedOf(onePoolReceipt.signature, onePoolSignedBytes);
assert.ok(onePoolFinalized);
const onePoolProofAddresses = [...new Set(onePoolClassic.next!.step.expectedWrites.map((write) => write.address))];
const finalizedOnePoolAccounts = onePoolProofAddresses.map((address) => {
  const index = fusedSimulationCapture.addresses.indexOf(address); const account = fusedSimulationCapture.accounts[index];
  assert.ok(account, `missing fused simulation account ${address}`);
  const data = account.data.slice(); const codecProof = onePoolAccountProofs.get(address);
  const codec = codecProof?.after.exists && codecProof.after.data.kind === "sdk-codec" ? codecProof.after.data.codec : null;
  if (codec === "feed-snapshot-v0") { putU64(data, 116, compositeFinalizedSlot); putU64(data, 124, compositeFinalizedSlot + 20n);
    putU64(data, 140, compositeFinalizedSlot); putU64(data, 148, compositeFinalizedSlot); }
  if (codec === "source-ring-v1") { putU64(data, 64, compositeFinalizedSlot); putU64(data, 72, compositeFinalizedSlot);
    putU64(data, 448, compositeFinalizedSlot); }
  return { address, ...account, lamports: onePoolPostBalances[onePoolMessage.staticAccounts.indexOf(address)]!,
    data: address === classicCollateralLock.address ? collateralLockData(compositeFinalizedSlot, compositeFinalizedBlockTime) : data };
});
const verifyOnePool = (accounts = finalizedOnePoolAccounts) => verifyMimirBetaFinalizedReceiptEvidence({ receipt: onePoolReceipt,
  preparedStep: onePoolClassic.next!, transaction: onePoolFinalized,
  postAccounts: { slot: compositeFinalizedSlot, addresses: onePoolProofAddresses, value: accounts } });
const onePoolObservation = await verifyOnePool();
assert.equal(onePoolObservation.state, "finalized");
{
  const prepared = onePoolClassic.next!;
  const walletMessage = feeOnlyRewrite(prepared.transaction.serializedMessage);
  const signatureBytes = new Uint8Array(await webcrypto.subtle.sign("Ed25519", receiptPayerKeys.privateKey, walletMessage));
  const receipt = createMimirBetaStageReceipt({ preparedStep: prepared, signature: bs58.encode(signatureBytes), attempt: 1,
    retryOfSignature: null, signedMessage: walletMessage });
  await authenticateMimirBetaReviewedStep(receipt);
  const signed = Uint8Array.from([...walletMessage, ...signatureBytes, ...new Uint8Array(64).fill(113)]);
  const observed = await verifyMimirBetaFinalizedReceiptEvidence({ receipt, preparedStep: prepared,
    transaction: onePoolFinalizedOf(receipt.signature, signed)!,
    postAccounts: { slot: compositeFinalizedSlot, addresses: onePoolProofAddresses, value: finalizedOnePoolAccounts } });
  assert.equal(observed.state, "finalized", "classic activation fee-only wallet rewrite finalizes");
}
const shortenedOnePoolRing = finalizedOnePoolAccounts.slice();
const onePoolRingIndex = onePoolProofAddresses.indexOf(onePoolRingWrite.address);
shortenedOnePoolRing[onePoolRingIndex] = { ...shortenedOnePoolRing[onePoolRingIndex]!,
  data: shortenedOnePoolRing[onePoolRingIndex]!.data.subarray(0, 543) };
await assert.rejects(() => verifyOnePool(shortenedOnePoolRing), /account data length postcondition mismatch/);
const onePoolLockIndex = onePoolProofAddresses.indexOf(classicCollateralLock.address);
const onePoolLockAccount = finalizedOnePoolAccounts[onePoolLockIndex]!;
const wrongOnePoolLockSlot = finalizedOnePoolAccounts.slice(); wrongOnePoolLockSlot[onePoolLockIndex] = {
  ...onePoolLockAccount, data: collateralLockData(compositeSimulationSlot, compositeFinalizedBlockTime),
};
await assert.rejects(() => verifyOnePool(wrongOnePoolLockSlot), /collateral-lock runtime fields differ from finalized transaction context/);
const wrongOnePoolLockTime = finalizedOnePoolAccounts.slice(); wrongOnePoolLockTime[onePoolLockIndex] = {
  ...onePoolLockAccount, data: collateralLockData(compositeFinalizedSlot, compositeSimulationUnixTs),
};
await assert.rejects(() => verifyOnePool(wrongOnePoolLockTime), /collateral-lock runtime fields differ from finalized transaction context/);
const driftedOnePoolLockData = collateralLockData(compositeFinalizedSlot, compositeFinalizedBlockTime); driftedOnePoolLockData[159] ^= 1;
const driftedOnePoolLock = finalizedOnePoolAccounts.slice(); driftedOnePoolLock[onePoolLockIndex] = {
  ...onePoolLockAccount, data: driftedOnePoolLockData,
};
await assert.rejects(() => verifyOnePool(driftedOnePoolLock), /account data postcondition hash mismatch/);
const reloadedOnePool = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
  pools: onePoolClassic.selectedPools!, receipts: [onePoolReceipt], observations: [onePoolObservation],
  assignedTickerConfig: onePoolClassic.plan.feed,
});
assert.equal(reloadedOnePool.reconciliation.action, "complete");
assert.equal(reloadedOnePool.next, null, "a successful fused transaction is not reissued on reload");
await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9), {
  pools: onePoolClassic.selectedPools!, assignedTickerConfig: onePoolClassic.plan.feed,
}), /ticker PDA is already assigned or malformed/);
const slotTickDraft = await creationFixture(1, [governanceAuthority], "classic", addr(9), { freshEvidenceSlot: 6n });
const slotTickReceipt = await signedStageReceipt(slotTickDraft.next!);
await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9), {
  receipts: [slotTickReceipt], preserveDraftPoolEvidence: true, freshEvidenceSlot: 7n,
}), (error: unknown) => error instanceof MimirBetaError && error.code === "RECEIPT_MISMATCH" &&
  error.message.includes("resume with the prepared selectedPools"));
const slotTickResume = await creationFixture(1, [governanceAuthority], "classic", addr(9), {
  pools: slotTickDraft.selectedPools!, receipts: [slotTickReceipt], preserveDraftPoolEvidence: true, freshEvidenceSlot: 7n,
});
assert.equal(slotTickResume.draftHash, slotTickDraft.draftHash, "resume after a finalized-slot tick keeps the receipt draft");
assert.equal(slotTickResume.reconciliation.action, "await-finality");
const occupiedProbe = await creationFixture(1, [governanceAuthority], "classic", addr(9), { pools: onePoolClassic.selectedPools! });
const occupiedProposal = JSON.parse(occupiedProbe.canonicalDraftJson).proposal as Address;
await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9), {
  pools: onePoolClassic.selectedPools!, occupiedProposalAddress: occupiedProposal,
}), (error: unknown) => error instanceof MimirBetaError && error.code === "SIMULATION_FAILED" &&
  error.message.includes("transient proposal must be absent"));
assert.doesNotMatch(onePoolClassic.canonicalDraftJson, /governance|approver|timelock|actionRevision/i);

const r35Adapters = [0, 1, 7, 1, 1] as const;
const r35BasePool = onePoolClassic.selectedPools![0]!;
const r35Pools = r35Adapters.map((adapterType, index) => ({
  ...r35BasePool, family: adapterType === 0 ? "orca-whirlpool" as const :
    adapterType === 1 ? "raydium-clmm" as const : "meteora-damm-v2" as const,
  pool: addr(35 + index), descriptorId: `r35-${index}`, canonicalPairKey: `r35-${index}`,
  evidenceHash: (index + 1).toString().repeat(64),
  readPlan: adapterType === 7 ? r35BasePool.readPlan : {
    ...r35BasePool.readPlan,
    allAddresses: [addr(70 + index * 3), addr(71 + index * 3), addr(72 + index * 3)],
    auxiliary: (["tick-array-lower", "tick-array-active", "tick-array-upper"] as const).map((role, offset) => ({
      role, index: String(offset), address: addr(70 + index * 3 + offset),
    })),
  },
  creation: { ...r35BasePool.creation, adapterType,
    bindingVariant: adapterType === 7 ? "direct" as const : "routeable" as const,
    staticAccounts: [{ role: "base-vault" as const, address: addr(32) }, { role: "quote-vault" as const, address: addr(33) },
      { role: "pool" as const, address: addr(35 + index) }, ...(adapterType === 7 ? [] : [{
        role: adapterType === 0 ? "whirlpools-config" as const : "amm-config" as const, address: addr(34),
      }])] },
}));
const r35Classic = await creationFixture(2, [governanceAuthority, approver], "classic", addr(9), { pools: r35Pools });
await provePreparedNext(r35Classic);
assert.equal(r35Classic.next!.step.expectedWrites[0]!.dataLengthAfter, 608 + 5 * 392);
assert.equal(r35Classic.next!.review.instructions[0]!.accounts.length, 7);
assert.equal(r35Classic.next!.step.expectedWrites.some((write) => write.proof.kind === "spl-token-burn-checked"), false);
assert.deepEqual(r35Classic.plan.steps.filter((step) => step.stepId.startsWith("classic:source-append:"))
  .map((step) => step.stepId), r35Adapters.map((_, index) => `classic:source-append:${index}`));
assert.equal(r35Classic.plan.steps.length, 7);
await proveSignerVectorLineage("classic", r35Classic.plan.steps, [
  { id: "classic:proposal-init", signers: [creator] },
  ...r35Adapters.map((_, index) => ({ id: `classic:source-append:${index}` as MimirBetaStepId, signers: [creator] })),
  { id: "classic:activate", signers: [creator, asset] },
]);
const r35ProposalData = fromBase64(r35Classic.next!.review.instructions[0]!.dataBase64);
assert.deepEqual([...r35ProposalData.subarray(0, 2)], [78, 2]);
const r35Init = r35ProposalData.subarray(2, 238);
assert.deepEqual([...r35Init.subarray(211, 215)], [5, 5, 3, 3]);
const r35Selected = r35Classic.selectedPools!;
const r35FeedId = await deriveMimirBetaClassicFeedId(addr(6), addr(2));
const r35Pdas = await deriveMimirBetaFeedPdas({ programId: addr(10), feedId: r35FeedId });
const r35Facts = [...new Map(r35Selected.flatMap((pool) => pool.creation.staticAccounts.map(({ address }) =>
  [address, { address, owner: addr(47), executable: false }] as const))).values()];
const r35Configured = r35Selected.map((pool) => ({ ...pool,
  minLiquidityNative: conservativeMintOracleSourceConfigFloor(pool.minLiquidityNative),
  minDepthTo50BpsNative: conservativeMintOracleSourceConfigFloor(pool.minDepthTo50BpsNative) }));
const r35Artifacts = await buildMimirBetaClassicSourceArtifacts({ programId: addr(10), feedId: r35FeedId,
  baseMint: addr(6), quoteMint: addr(2), pools: r35Configured, physicalAccounts: r35Facts });
assert.deepEqual(r35Artifacts.artifacts.map(({ source }) => source.venueGroup), [0, 1, 2, 1, 1]);
assert.equal(r35Artifacts.lifecycleGroupCount, 3);
const r35ExpectedPlanHash = await computeMimirBetaClassicPlanHash({ feedId: r35FeedId,
  profile: classicPolicy.profile, riskTier: classicPolicy.riskTier, minSources: 5, minVenues: 3, minCorrelationGroups: 3,
  maxDispersionBps: classicPolicy.maxDispersionBps, maxSourceActivityAgeSlots: classicPolicy.maxSourceActivityAgeSlots,
  priceExponent: classicPolicy.priceExponent, baseMint: addr(6), quoteMint: addr(2), sourceSetRoot: r35Artifacts.sourceSetRoot,
  staticAccountsRoot: r35Artifacts.staticAccountsRoot, twap: r35Pdas.twap[0], anchorPolicyHash: classicPolicy.anchorPolicyHash,
  adapterMask: r35Artifacts.adapterMask });
const r35Draft = JSON.parse(r35Classic.canonicalDraftJson) as { planHash: string; configByteHash: string };
assert.equal(r35Draft.planHash, base64(r35ExpectedPlanHash));
assert.equal(r35Draft.configByteHash, base64(await sha256(r35Init)));
const oldStagedReceipt = await signedStageReceipt(r35Classic.next!);
await assert.rejects(() => creationFixture(1, [governanceAuthority], "classic", addr(9), {
  pools: onePoolClassic.selectedPools!, receipts: [oldStagedReceipt],
}), code("RECEIPT_MISMATCH"), "old staged one-pool lineage is never migrated or replayed as fused");
const disabledAdapterCalls = { blockhash: 0, simulation: 0 };
await assert.rejects(() => creationFixture(1, [creator], "classic", addr(9), {
  supportedAdapterMask: 0x5fn, preparationCalls: disabledAdapterCalls,
}), code("PLAN_STALE"));
assert.deepEqual(disabledAdapterCalls, { blockhash: 0, simulation: 0 });
const canonicalPdas = await deriveMimirBetaCanonicalPdas(addr(10));
function decodeMimirInstruction(wire: string) {
  const transaction = getTransactionDecoder().decode(fromBase64(wire));
  const message = getCompiledTransactionMessageDecoder().decode(transaction.messageBytes);
  assert.equal(message.version, 1);
  if (message.version !== 1) throw new Error("expected TxV1");
  const index = message.instructionHeaders.findIndex((header) => message.staticAccounts[header.programAccountIndex] === addr(10));
  assert.notEqual(index, -1);
  const payload = message.instructionPayloads[index]!;
  return { header: message.instructionHeaders[index]!, payload,
    accounts: payload.instructionAccountIndices.map((accountIndex) => message.staticAccounts[accountIndex]!) };
}
function decodeMimirInstructionData(wire: string) {
  const transaction = getTransactionDecoder().decode(fromBase64(wire));
  const message = getCompiledTransactionMessageDecoder().decode(transaction.messageBytes);
  assert.equal(message.version, 1);
  if (message.version !== 1) throw new Error("expected TxV1");
  return message.instructionHeaders.flatMap((header, index) =>
    message.staticAccounts[header.programAccountIndex] === addr(10) ? [message.instructionPayloads[index]!.instructionData] : []);
}
function decodeMimirInstructions(wire: string, programId = addr(10)) {
  const transaction = getTransactionDecoder().decode(fromBase64(wire));
  const message = getCompiledTransactionMessageDecoder().decode(transaction.messageBytes);
  assert.equal(message.version, 1);
  if (message.version !== 1) throw new Error("expected TxV1");
  return message.instructionHeaders.flatMap((header, index) =>
    message.staticAccounts[header.programAccountIndex] === programId ? [{
      data: message.instructionPayloads[index]!.instructionData,
      accounts: message.instructionPayloads[index]!.instructionAccountIndices.map((accountIndex) => message.staticAccounts[accountIndex]!),
    }] : []);
}
assert.equal(classicCollateralLock.proof.kind, "account");
if (classicCollateralLock.proof.kind !== "account" || !classicCollateralLock.proof.after.exists ||
  classicCollateralLock.proof.after.data.kind !== "sdk-codec") throw new Error("fused classic collateral lock must use runtime codec");
assert.equal(classicCollateralLock.proof.after.data.length, 160);
assert.equal(classicCollateralLock.proof.after.data.codec, "mimir-exact-layout-v1");
assert.equal(onePoolClassic.next!.review.simulation.contextSlot, compositeSimulationSlot);
assert.notEqual(compositeSimulationSlot, compositeFinalizedSlot);

const compositeCalls = { blockhash: 0, simulation: 0 }; const compositeWire = { value: null as string | null };
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), {
  preparationCalls: compositeCalls, simulationWire: compositeWire,
}), /captured activation simulation/);
assert.deepEqual(compositeCalls, { blockhash: 1, simulation: 1 });
const compositeInstruction = decodeMimirInstruction(compositeWire.value!);
assert.equal(compositeInstruction.payload.instructionData[0], 81);
assert.equal(compositeInstruction.payload.instructionAccountIndices.length, 37);
assert.ok(fromBase64(compositeWire.value!).length <= 4096, "N5 tag81 transaction fits the complete TxV1 packet limit");
assert.equal(compositeInstruction.accounts[2], canonicalPdas.registry[0]);
assert.equal(compositeInstruction.accounts[4], canonicalPdas.admin[0]);
const noncanonicalInput: MimirBetaCompositeComponentInput[] = [];
const conversionFeed = await deriveMimirBetaClassicFeedId("So11111111111111111111111111111111111111112" as Address, addr(2));
const [conversionSource] = await deriveMimirBetaPda({ programId: addr(10), seed: "source_config",
  values: [addressBytes(conversionFeed), Uint8Array.of(0)] });
const reorderedComposite = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, reverseComponents: true,
  useCanonicalSolConversion: true, componentInputCapture: noncanonicalInput,
});
const reorderedInstruction = decodeMimirInstruction(base64(reorderedComposite.next!.transaction.serializedTransaction));
const canonicalSources = Array.from({ length: 5 }, (_, index) => bytesAddress(
  reorderedInstruction.payload.instructionData.subarray(1 + 224 + index * 80 + 32, 1 + 224 + index * 80 + 64)));
const expectedCanonicalSources = canonicalizeMimirBetaCompositeComponents(noncanonicalInput).map(({ sourceConfig }) => sourceConfig);
assert.deepEqual(noncanonicalInput.map((component) => component.sourceConfig), [...expectedCanonicalSources].reverse(),
  "public preparation does not mutate or reorder component input");
assert.deepEqual(canonicalSources, expectedCanonicalSources);
assert.deepEqual(reorderedInstruction.accounts.slice(7, 13), [...canonicalSources, conversionSource],
  "tag81 source accounts follow encoded canonical positions and keep optional conversion last");
assert.equal(reorderedComposite.next!.review.instructions.some((instruction) => [77, 82].includes(fromBase64(instruction.dataBase64)[0]!)), false,
  "configuration never stages time-sensitive readiness");
assert.deepEqual(reorderedComposite.plan.steps.map((step) => step.stepId), ["composite:configure", "composite:activate"]);
assert.equal(reorderedComposite.next!.step.stepId, "composite:configure");
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, useCanonicalSolConversion: true, nativeDeepConversion: true,
}), (error: unknown) => error instanceof MimirBetaConversionUnavailableError && error.code === "CREATION_CONTEXT_REQUIRED" &&
  error.reason === "unsupported");
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, useCanonicalSolConversion: true, staleNativeDeepConversion: true,
}), (error: unknown) => error instanceof MimirBetaConversionUnavailableError && error.reason === "not-ready" &&
  error.message.includes("history-preserving refresh"));
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, useCanonicalSolConversion: true, mixedConversion: true,
}), (error: unknown) => error instanceof MimirBetaConversionUnavailableError && error.code === "CREATION_CONTEXT_REQUIRED" &&
  error.reason === "unsupported");
const validNativeConverter = offlineNativeConverter();
const nativeCompositePoststate: NonNullable<Parameters<typeof creationFixture>[4]>["simulationCapture"] = { addresses: [], accounts: [] };
const refreshedNativeComposite = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, componentCount: 4, solQuotedComponent: true,
  nativeConverter: validNativeConverter, slot: validNativeConverter.contextSlot, simulationCapture: nativeCompositePoststate,
});
const nativeConfigureReceipt = await signedStageReceipt(refreshedNativeComposite.next!);
const nativeConfigureObservation = { state: "finalized" as const, stepId: nativeConfigureReceipt.stepId,
  signature: nativeConfigureReceipt.signature, observedSlot: compositeFinalizedSlot, accountContextSlot: compositeFinalizedSlot,
  messageHash: nativeConfigureReceipt.messageHash, evidenceHash: "e".repeat(64),
  writes: nativeConfigureReceipt.reviewedStep.step.expectedWrites.map((write, index) => ({ index, address: write.address,
    kind: write.proof.kind, evidenceHash: "f".repeat(64) })) };
const refreshedNativeCompositeRoot = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, componentCount: 4, solQuotedComponent: true,
  nativeConverter: validNativeConverter, slot: validNativeConverter.contextSlot, simulationCapture: nativeCompositePoststate,
  receipts: [nativeConfigureReceipt], observations: [nativeConfigureObservation],
});
assert.equal(refreshedNativeCompositeRoot.next!.step.stepId, "composite:activate");
const nativeRing = (await deriveMimirBetaPda({ programId: validNativeConverter.programId, seed: "source_ring",
  values: [addressBytes(validNativeConverter.feedId), Uint8Array.of(0), Uint8Array.of(1, 0)] }))[0];
const nativeSnapshot = (await deriveMimirBetaFeedPdas({ programId: validNativeConverter.programId,
  feedId: validNativeConverter.feedId })).snapshot[0];
const nativeTwap = (await deriveMimirBetaFeedPdas({ programId: validNativeConverter.programId,
  feedId: validNativeConverter.feedId })).twap[0];
const nativeInstructions = refreshedNativeCompositeRoot.next!.review.instructions;
const nativeTags = nativeInstructions.map(({ dataBase64 }) => fromBase64(dataBase64)[0]);
const nativeTag77 = nativeInstructions.findIndex(({ dataBase64, accounts }) => fromBase64(dataBase64)[0] === 77 &&
  accounts.some(({ address }) => address === nativeRing));
const nativeTag60 = nativeInstructions.findIndex(({ dataBase64, accounts }) => fromBase64(dataBase64)[0] === 60 &&
  accounts.some(({ address }) => address === nativeTwap));
const nativeRoot65 = nativeInstructions.findIndex(({ dataBase64 }) => fromBase64(dataBase64)[0] === 65);
assert.ok(nativeTag77 >= 0 && nativeTag60 > nativeTag77,
  `authenticated native tag77+60 are composed in order; step=${refreshedNativeCompositeRoot.next!.step.stepId}, tags=${nativeTags}`);
assert.equal(nativeRoot65, nativeTag60 + 1, "native refresh is assembled immediately before the Composite root tag65");
assert.equal(nativeTag60, nativeTag77 + 1);
const freshNativeConverter = offlineNativeConverter("valid", true);
const freshNativeConfigure = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, componentCount: 4, solQuotedComponent: true,
  nativeConverter: freshNativeConverter, slot: freshNativeConverter.contextSlot, simulationCapture: { addresses: [], accounts: [] },
});
const freshNativeReceipt = await signedStageReceipt(freshNativeConfigure.next!);
const freshNativeRoot = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, componentCount: 4, solQuotedComponent: true,
  nativeConverter: freshNativeConverter, slot: freshNativeConverter.contextSlot, simulationCapture: { addresses: [], accounts: [] },
  receipts: [freshNativeReceipt], observations: [{ state: "finalized" as const, stepId: freshNativeReceipt.stepId,
    signature: freshNativeReceipt.signature, observedSlot: compositeFinalizedSlot, accountContextSlot: compositeFinalizedSlot,
    messageHash: freshNativeReceipt.messageHash, evidenceHash: "e".repeat(64),
    writes: freshNativeReceipt.reviewedStep.step.expectedWrites.map((write, index) => ({ index, address: write.address,
      kind: write.proof.kind, evidenceHash: "f".repeat(64) })) }],
});
const freshNativeTags = freshNativeRoot.next!.review.instructions.map(({ dataBase64 }) => fromBase64(dataBase64)[0]);
assert.deepEqual(freshNativeTags.slice(-3), [77, 60, 65], "a fresh native converter is still refreshed right before tag65");
for (const [address, length] of [[nativeRing, 544], [nativeTwap, 640], [nativeSnapshot, 512]] as const) {
  const write = refreshedNativeCompositeRoot.next!.step.expectedWrites.find((entry) => entry.address === address);
  assert.equal(write?.effect, "write");
  assert.equal(write?.dataLengthAfter, length, `native refresh writes exact ${length}-byte state`);
  const postIndex = nativeCompositePoststate.addresses.indexOf(address);
  assert.ok(postIndex >= 0 && nativeCompositePoststate.accounts[postIndex], `native poststate includes ${address}`);
  assert.equal(nativeCompositePoststate.accounts[postIndex]!.data.length, length);
}
const nativeSnapshotAfter = nativeCompositePoststate.accounts[nativeCompositePoststate.addresses.indexOf(nativeSnapshot)]!;
const nativeRingAfter = nativeCompositePoststate.accounts[nativeCompositePoststate.addresses.indexOf(nativeRing)]!;
const nativeTwapAfter = nativeCompositePoststate.accounts[nativeCompositePoststate.addresses.indexOf(nativeTwap)]!;
assert.equal(nativeSnapshotAfter.data[OFFSETS.snapshotSource], 2, "native refresh preserves snapshotSource2");
assert.equal(nativeRingAfter.data[RING_OFFSETS.windowFlags], 3, "native source ring keeps its authenticated history flags");
assert.ok(new DataView(nativeTwapAfter.data.buffer, nativeTwapAfter.data.byteOffset).getBigUint64(TWAP_OFFSETS.revision, true) > 0n);
const nativeTerminalPrepared = refreshedNativeCompositeRoot.next!;
const nativeTerminalReceipt = await signedStageReceipt(nativeTerminalPrepared);
assert.equal((await authenticateMimirBetaReviewedStep(nativeTerminalReceipt)).review.instructions.length,
  nativeTerminalPrepared.review.instructions.length, "no-burn native activation receipt accepts tag77+60 as one pair");
const assertNativeFused = async (prepared: typeof nativeTerminalPrepared) => {
  const signatureBytes = new Uint8Array(await webcrypto.subtle.sign("Ed25519", receiptPayerKeys.privateKey,
    prepared.transaction.serializedMessage));
  const signedTransaction = prepared.transaction.serializedTransaction.slice();
  signedTransaction.set(signatureBytes, prepared.transaction.serializedMessage.length);
  await assertMimirBetaFusedSignedTransaction({ preparedStep: prepared, signedTransaction,
    signatures: [{ address: receiptPayer, signature: signatureBytes }] });
};
await assertNativeFused(nativeTerminalPrepared);
{
  const walletMessage = feeOnlyRewrite(nativeTerminalPrepared.transaction.serializedMessage);
  const signatureBytes = new Uint8Array(await webcrypto.subtle.sign("Ed25519", receiptPayerKeys.privateKey, walletMessage));
  const signatures = [{ address: receiptPayer, signature: signatureBytes }];
  await assertMimirBetaFusedSignedTransaction({ preparedStep: nativeTerminalPrepared,
    signedTransaction: Uint8Array.from([...walletMessage, ...signatureBytes]), signatures });
  const receipt = createMimirBetaStageReceipt({ preparedStep: nativeTerminalPrepared, signature: bs58.encode(signatureBytes),
    attempt: 1, retryOfSignature: null, signedMessage: walletMessage });
  await authenticateMimirBetaReviewedStep(receipt);
  const reviewedSignature = new Uint8Array(await webcrypto.subtle.sign("Ed25519", receiptPayerKeys.privateKey,
    nativeTerminalPrepared.transaction.serializedMessage));
  await assert.rejects(() => assertMimirBetaFusedSignedTransaction({ preparedStep: nativeTerminalPrepared,
    signedTransaction: Uint8Array.from([...walletMessage, ...reviewedSignature]),
    signatures: [{ address: receiptPayer, signature: reviewedSignature }] }), code("RECEIPT_MISMATCH"));
  const mutated = walletMessage.slice(); mutated[mutated.length - 1] ^= 1;
  const mutatedSignature = new Uint8Array(await webcrypto.subtle.sign("Ed25519", receiptPayerKeys.privateKey, mutated));
  await assert.rejects(() => assertMimirBetaFusedSignedTransaction({ preparedStep: nativeTerminalPrepared,
    signedTransaction: Uint8Array.from([...mutated, ...mutatedSignature]),
    signatures: [{ address: receiptPayer, signature: mutatedSignature }] }), code("RECEIPT_MISMATCH"));
}
const nativePairWrites = nativeTerminalPrepared.step.expectedWrites.filter((write) => write.proof.kind === "account" &&
  write.proof.after.exists && write.proof.after.data.kind === "sdk-codec" &&
  write.proof.after.data.codec.startsWith("native-mono-"));
assert.equal(nativePairWrites.length, 3, "native tag77+60 proofs keep all three account writes");
const nativePairInstructions = [nativeInstructions[nativeTag77]!, nativeInstructions[nativeTag60]!];
assert.deepEqual(nativePairInstructions.map(({ dataBase64 }) => fromBase64(dataBase64)[0]), [77, 60]);
const nativeReadinessStep = { ...nativeTerminalPrepared.step, stepId: "composite:existing-ready" as const,
  ordinal: 0, prerequisiteStepIds: [], expectedWrites: nativePairWrites };
const nativeReadinessInstructions = nativePairInstructions.map((instruction) => ({ programAddress: instruction.programAddress,
  accounts: instruction.accounts, data: fromBase64(instruction.dataBase64) }));
const nativeReadinessTransaction = await compileMimirBetaTransactionV1({ feePayer: receiptPayer,
  recentBlockhash: "11111111111111111111111111111111", lastValidBlockHeight: 0n,
  instructions: nativeReadinessInstructions });
const nativeReadinessExpectedWritesHash = await createExpectedWritesHash(nativeReadinessStep.expectedWrites);
const nativeReadinessStepIntentHash = await createStepIntentHash({ draftHash: nativeTerminalPrepared.review.draftHash,
  step: nativeReadinessStep, expectedWritesHash: nativeReadinessExpectedWritesHash });
const nativeReadinessInstructionReviews = await Promise.all(nativeReadinessInstructions.map(async (instruction) => ({
  programAddress: instruction.programAddress, accounts: instruction.accounts, dataBase64: base64(instruction.data),
  dataSha256: hex(await sha256(instruction.data)),
})));
const nativeReadinessReviewBase = { ...nativeTerminalPrepared.review, stepId: nativeReadinessStep.stepId,
  requiredSigners: nativeReadinessTransaction.requiredSigners, instructions: nativeReadinessInstructionReviews,
  expectedWrites: nativeReadinessStep.expectedWrites, messageHash: nativeReadinessTransaction.messageHash,
  expectedWritesHash: nativeReadinessExpectedWritesHash, stepIntentHash: nativeReadinessStepIntentHash,
  packet: nativeReadinessTransaction.packet };
const nativeReadinessReview = await createReviewHash(nativeReadinessReviewBase);
const nativeReadinessPrepared = { step: nativeReadinessStep, transaction: nativeReadinessTransaction,
  review: nativeReadinessReviewBase, ...nativeReadinessReview };
const nativeReadinessReceipt = await signedStageReceipt(nativeReadinessPrepared);
await authenticateMimirBetaReviewedStep(nativeReadinessReceipt);
await assertNativeFused(nativeReadinessPrepared);
const reversedNativeReadiness = { ...nativeReadinessPrepared, review: { ...nativeReadinessPrepared.review,
  instructions: [...nativeReadinessPrepared.review.instructions].reverse() } };
await assert.rejects(() => assertMimirBetaFusedSignedTransaction({ preparedStep: reversedNativeReadiness,
  signedTransaction: nativeReadinessTransaction.serializedTransaction,
  signatures: [{ address: receiptPayer, signature: new Uint8Array(64).fill(1) }] }), code("RECEIPT_MISMATCH"));
const mixedFeedTag60 = fromBase64(nativeReadinessPrepared.review.instructions[1]!.dataBase64); mixedFeedTag60[1] ^= 1;
const mixedFeedNativeReadiness = { ...nativeReadinessPrepared, review: { ...nativeReadinessPrepared.review,
  instructions: [nativeReadinessPrepared.review.instructions[0]!, { ...nativeReadinessPrepared.review.instructions[1]!,
    dataBase64: base64(mixedFeedTag60), dataSha256: hex(await sha256(mixedFeedTag60)) }] } };
await assert.rejects(() => assertMimirBetaFusedSignedTransaction({ preparedStep: mixedFeedNativeReadiness,
  signedTransaction: nativeReadinessTransaction.serializedTransaction,
  signatures: [{ address: receiptPayer, signature: new Uint8Array(64).fill(1) }] }), code("RECEIPT_MISMATCH"));
for (const history of ["invalid", "unavailable"] as const) {
  await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), {
    componentCount: 4, solQuotedComponent: true, nativeConverter: offlineNativeConverter(history),
    slot: validNativeConverter.contextSlot,
  }), code("PLAN_STALE"), `native ${history} history stays fail-closed`);
}
const compositeClassicWire = { value: null as string | null };
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), {
  componentCount: 2, compositeCreateClassicPool: liveCapacityPool, simulationWire: compositeClassicWire,
}), /captured activation simulation/);
const compositeClassicAppend = decodeMimirInstructionData(compositeClassicWire.value!).find((data) => data[0] === 78 && data[1] === 1)!;
assert.ok(compositeClassicAppend, "Composite-created Classic includes a source append");
assert.equal(readU128(compositeClassicAppend, 57), 38_850_640n);
assert.equal(readU128(compositeClassicAppend, 73), 97_004n);
const solQuotedChildPool: MimirBetaEligiblePool = { ...liveCapacityPool, pool: addr(76), baseMint: addr(74), quoteMint: nativeSolMint,
  baseVault: addr(77), quoteVault: addr(78), canonicalMint0: addr(74), canonicalMint1: nativeSolMint,
  descriptorId: "missing-sol-child", descriptorHash: "b".repeat(64), canonicalPairKey: "missing-sol-child", evidenceHash: "c".repeat(64),
  creation: { ...liveCapacityPool.creation, staticAccounts: [{ role: "base-vault", address: addr(77) },
    { role: "quote-vault", address: addr(78) }, { role: "pool", address: addr(76) }] } };
const mixedSolQuoteComponents: MimirBetaCompositeComponentInput[] = [];
const mixedSolQuote = await creationFixture(1, [creator], "composite", addr(9), { componentCount: 2,
  compositeCreateClassicPool: solQuotedChildPool, useCanonicalSolConversion: true,
  componentInputCapture: mixedSolQuoteComponents });
assert.equal(mixedSolQuote.next!.step.stepId, "composite:classic-activate:0");
const solChildFeedId = await deriveMimirBetaClassicFeedId(addr(74), nativeSolMint);
const [solChildSourceConfig] = await deriveMimirBetaPda({ programId: addr(10), seed: "source_config",
  values: [addressBytes(solChildFeedId), Uint8Array.of(0)] });
assert.equal(mixedSolQuoteComponents[0]!.feedId, solChildFeedId, "missing Classic feed ID binds selected SOL quote");
assert.equal(mixedSolQuoteComponents[0]!.sourceConfig, solChildSourceConfig, "missing Classic source PDA binds selected SOL quote");
assert.equal(mixedSolQuote.selectedPools![0]!.quoteMint, nativeSolMint);
const resumedOccupiedSolQuote = await creationFixture(1, [creator], "composite", addr(9), { componentCount: 2,
  successfulCompositeActivation: true, compositeCreateClassicPool: solQuotedChildPool,
  useCanonicalSolConversion: true, occupiedCompositeClassic: true });
assert.equal(resumedOccupiedSolQuote.plan.steps.some(({ stepId }) => stepId === "composite:classic-activate:0"), false,
  "resume reconciles the occupied SOL-quoted Classic tuple");
assert.equal(resumedOccupiedSolQuote.next!.step.stepId, "composite:activate");
const resumedTag81 = decodeMimirInstructions(base64(resumedOccupiedSolQuote.next!.transaction.serializedTransaction))
  .find(({ data }) => data[0] === 81)!;
assert.equal(decodeMimirCompositeConfig(resumedTag81.data.subarray(1, 657)).quoteMint, addr(2),
  "Composite root keeps its USDC quote");
const resumedVariantTag81 = decodeMimirInstructions(base64((await creationFixture(1, [creator], "composite", addr(9), { componentCount: 2,
  successfulCompositeActivation: true, compositeCreateClassicPool: solQuotedChildPool, useCanonicalSolConversion: true,
  occupiedCompositeClassic: true, compositeCreateClassicVariant: 7 })).next!.transaction.serializedTransaction)).find(({ data }) => data[0] === 81)!;
assert.equal(resumedVariantTag81.data.length, 657 + 1 + 3 * 2, "nonzero inline component emits the tag-81 hint tail");
assert.deepEqual([0, 1, 2].map((index) => resumedVariantTag81.data[658 + 2 * index]! | resumedVariantTag81.data[659 + 2 * index]! << 8).sort(),
  [0, 0, 7], "hints carry the inline v7 component, the existing v0 component and the v0 converter");
assert.equal(decodeMimirInstructions(base64(resumedOccupiedSolQuote.next!.transaction.serializedTransaction))
  .find(({ data }) => data[0] === 81)!.data.length, 657, "all-v0 closure keeps the legacy tag-81 form");
const converterFeedId = await deriveMimirBetaClassicFeedId(nativeSolMint, addr(2));
const [converterSourceConfig] = await deriveMimirBetaPda({ programId: addr(10), seed: "source_config",
  values: [addressBytes(converterFeedId), Uint8Array.of(0)] });
assert.ok(resumedTag81.accounts.includes(converterSourceConfig), "root retains its verified SOL conversion source");
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), { componentCount: 2,
  compositeCreateClassicPool: solQuotedChildPool }), code("INVALID_ARGUMENT"), "SOL-quoted missing Classic requires a converter");
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), { componentCount: 2,
  compositeCreateClassicPool: { ...solQuotedChildPool, quoteMint: addr(7), canonicalMint1: addr(7) } }),
code("INVALID_ARGUMENT"), "third quote mint is rejected");
const missingFivePools = Array.from({ length: 5 }, (_, index): MimirBetaEligiblePool => ({
  ...liveCapacityPool, baseMint: addr(150 + index), pool: addr(160 + index), baseVault: addr(170 + index),
  quoteVault: addr(180 + index), descriptorId: `missing-five-${index}`,
  descriptorHash: (index + 20).toString(16).padStart(64, "0"), canonicalPairKey: `missing-five-${index}`,
  evidenceHash: (index + 30).toString(16).padStart(64, "0"), creation: { ...liveCapacityPool.creation,
    staticAccounts: [{ role: "base-vault", address: addr(170 + index) },
      { role: "quote-vault", address: addr(180 + index) }, { role: "pool", address: addr(160 + index) }] },
}));
let missingFiveResume = { successfulCompositeActivation: true as const, compositeCreateClassicPools: missingFivePools,
  maxComponentSnapshotAgeSlots: 150, collateralAccountAddress: canonicalCreatorCollateralAta };
const missingFivePreflightCalls = { blockhash: 0, simulation: 0 };
const missingFivePreflight = await creationFixture(1, [creator], "composite", addr(9), {
  ...missingFiveResume, allowCollateralFunding: true, collateralAccountMissing: true,
  preparationCalls: missingFivePreflightCalls,
}).catch((error: unknown) => error);
assert.ok(missingFivePreflight instanceof MimirBetaCollateralRequiredError);
assert.equal(missingFivePreflight.requiredAmountRaw, classicCollateralTariff * 6n,
  "remaining plan includes five missing Classic burns and the Composite root burn");
assert.deepEqual(missingFivePreflightCalls, { blockhash: 0, simulation: 0 });
let missingFive = await creationFixture(1, [creator], "composite", addr(9), missingFiveResume);
missingFiveResume = { ...missingFiveResume, compositeCreateClassicPools: [...missingFive.selectedPools!] };
const missingFiveReceipts: MimirBetaStageReceipt[] = [];
const missingFiveObservations: import("../src/beta/review.js").ReconciliationObservation[] = [];
const finalizeMissingFiveStep = async () => {
  const prepared = missingFive.next!;
  const receipt = await signedStageReceipt(prepared);
  missingFiveReceipts.push(receipt);
  missingFiveObservations.push({ state: "finalized", stepId: receipt.stepId, signature: receipt.signature,
    observedSlot: compositeFinalizedSlot, accountContextSlot: compositeFinalizedSlot, messageHash: receipt.messageHash,
    evidenceHash: (40 + missingFiveReceipts.length).toString(16).padStart(64, "0"),
    writes: receipt.reviewedStep.step.expectedWrites.map((write, index) => ({ index, address: write.address,
      kind: write.proof.kind, evidenceHash: (50 + index).toString(16).padStart(64, "0") })) });
};
assert.deepEqual(missingFive.plan.steps.map(({ stepId }) => stepId), [
  "composite:classic-activate:0", "composite:classic-activate:1", "composite:classic-activate:2",
  "composite:classic-activate:3", "composite:classic-activate:4", "composite:configure", "composite:activate",
]);
for (let index = 0; index < 5; index += 1) {
  assert.equal(missingFive.next!.step.stepId, `composite:classic-activate:${index}`);
  assert.ok(missingFive.next!.transaction.packet.fitsPacketLimit);
  await finalizeMissingFiveStep();
  missingFive = await creationFixture(1, [creator], "composite", addr(9), {
    ...missingFiveResume, receipts: missingFiveReceipts, observations: missingFiveObservations,
  });
}
assert.equal(missingFive.next!.step.stepId, "composite:configure");
const finalizedClassicsPreflight = await creationFixture(1, [creator], "composite", addr(9), {
  ...missingFiveResume, allowCollateralFunding: true, collateralAccountMissing: true,
  receipts: missingFiveReceipts, observations: missingFiveObservations,
}).catch((error: unknown) => error);
assert.ok(finalizedClassicsPreflight instanceof MimirBetaCollateralRequiredError);
assert.equal(finalizedClassicsPreflight.requiredAmountRaw, classicCollateralTariff,
  "finalized Classic burns are omitted while the unconfigured Composite root burn remains");
assert.deepEqual(missingFive.next!.review.instructions.map((instruction) => fromBase64(instruction.dataBase64)[0]), [177, 14, 236, 81]);
assert.deepEqual(missingFive.next!.transaction.requiredSigners, [creator, asset]);
assert.ok(missingFive.next!.transaction.packet.fitsPacketLimit);
await finalizeMissingFiveStep();
missingFive = await creationFixture(1, [creator], "composite", addr(9), {
  ...missingFiveResume, receipts: missingFiveReceipts, observations: missingFiveObservations,
});
assert.equal(missingFive.next!.step.stepId, "composite:activate");
const readinessOnlyCalls = { blockhash: 0, simulation: 0 };
const readinessOnly = await creationFixture(1, [creator], "composite", addr(9), {
  ...missingFiveResume, allowCollateralFunding: true, collateralAccountMissing: true, collateralBalanceRaw: 0n,
  receipts: missingFiveReceipts, observations: missingFiveObservations, preparationCalls: readinessOnlyCalls,
});
assert.equal(readinessOnly.next!.step.stepId, "composite:activate");
assert.equal(readinessOnlyCalls.simulation, 1,
  "finalized configuration and readiness-only root step do not require another collateral burn");
assert.equal(readinessOnly.next!.step.expectedWrites.filter((write) => write.proof.kind === "spl-token-burn-checked").length, 0,
  "readiness-only review has no collateral burn");
assert.ok(missingFive.next!.transaction.packet.fitsPacketLimit);
assert.deepEqual(missingFive.next!.transaction.requiredSigners, [creator]);
assert.deepEqual(missingFive.next!.review.instructions.map((instruction) => fromBase64(instruction.dataBase64)[0]), [77, 77, 77, 77, 77, 65]);
{
  const aged = { ...missingFiveResume, receipts: missingFiveReceipts, observations: missingFiveObservations, slot: 400n };
  const agedRoot = await creationFixture(1, [creator], "composite", addr(9), aged);
  assert.deepEqual(agedRoot.next!.review.instructions.map((instruction) => fromBase64(instruction.dataBase64)[0]), [77, 77, 77, 77, 77, 65],
    "an aged current-point component is refreshed by tag 77 immediately before tag 65 and simulates");
  const program = missingFive.plan.programId;
  for (const [code, rejection] of [[15, "STALE_SOURCE_ACTIVITY"], [54, "INVALID_SOURCE_RING"], [16, "QUOTE_NOT_OK"]] as const) {
    const failure = await creationFixture(1, [creator], "composite", addr(9), { ...aged,
      simulationErr: { InstructionError: [5, { Custom: code }] } }).catch((error: unknown) => error);
    assert.ok(failure instanceof MimirBetaSimulationError);
    const { logs, ...facts } = JSON.parse(JSON.stringify(failure));
    assert.equal(logs.length, 2);
    assert.deepEqual(facts, { code: "SIMULATION_FAILED", message: failure.message,
      instructionIndex: 5, customCode: code, programId: program, outerProgramId: program, mimirTag: 65, rejection });
  }
  const token = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
  const nested = await creationFixture(1, [creator], "composite", addr(9), { ...aged,
    simulationErr: { InstructionError: [5, { Custom: 15 }] }, simulationLogs: [`Program ${program} invoke [1]`, `Program ${token} invoke [2]`,
      `Program ${token} failed: custom program error: 0xf`, `Program ${program} failed: custom program error: 0xf`] }).catch((error: unknown) => error);
  assert.ok(nested instanceof MimirBetaSimulationError);
  assert.deepEqual([nested.rejection, nested.customCode, nested.programId, nested.outerProgramId, nested.mimirTag],
    [null, 15, token, program, 65], "an inner CPI Custom code is never relabelled as a Mimir rejection");
}
const missingFiveRoot = missingFive;
const missingFiveRootReceipt = await signedStageReceipt(missingFiveRoot.next!);
const missingFiveRootObservation = { state: "finalized" as const, stepId: missingFiveRootReceipt.stepId,
  signature: missingFiveRootReceipt.signature, observedSlot: 157n, accountContextSlot: 157n,
  messageHash: missingFiveRootReceipt.messageHash, evidenceHash: "c".repeat(64),
  writes: missingFiveRootReceipt.reviewedStep.step.expectedWrites.map((write, index) => ({ index, address: write.address,
    kind: write.proof.kind, evidenceHash: "d".repeat(64) })) };
const missingFiveComplete = await creationFixture(1, [creator], "composite", addr(9), {
  ...missingFiveResume, slot: 157n, receipts: [...missingFiveReceipts, missingFiveRootReceipt],
  observations: [...missingFiveObservations, missingFiveRootObservation],
});
assert.equal(missingFiveComplete.reconciliation.action, "complete");
assert.equal(missingFiveComplete.next, null);
for (const stagedPrefixInvalid of ["malformed", "future"] as const) {
  const calls = { blockhash: 0, simulation: 0 };
  await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), {
    ...missingFiveResume, slot: 156n, existingReadySlot: 5n, stagedPrefixInvalid,
    receipts: missingFiveReceipts, observations: missingFiveObservations, preparationCalls: calls,
  }), /prefix component source ring/);
  assert.equal(calls.simulation, 0, `later ${stagedPrefixInvalid} prefix rejects before simulation`);
}
assert.equal(missingFiveRoot.next!.transaction.packet.signatureCount, 1);
assert.equal(missingFiveRoot.next!.transaction.packet.instructionCount, 6);

const inlineRevalidations = { count: 0, slots: [] as bigint[] };
let inlineRootResume: NonNullable<Parameters<typeof creationFixture>[4]> = { successfulCompositeActivation: true,
  componentCount: 2, compositeCreateClassicPool: { ...liveCapacityPool, baseMint: addr(61) },
  compositeCreateClassicIndex: 1, sentinelOrdinary: true, maxComponentSnapshotAgeSlots: 150,
  revalidationCalls: inlineRevalidations };
const inlineSeed = await creationFixture(1, [creator], "composite", addr(9), inlineRootResume);
inlineRootResume = { ...inlineRootResume, compositeCreateClassicPool: inlineSeed.selectedPools![0]! };
const inlinePrior = await creationFixture(1, [creator], "composite", addr(9), {
  ...inlineRootResume, freshEvidenceSlot: 20n, preserveDraftPoolEvidence: true,
});
let inlineRoot = await creationFixture(1, [creator], "composite", addr(9), {
  ...inlineRootResume, freshEvidenceSlot: 21n, preserveDraftPoolEvidence: true,
});
assert.equal(inlineRoot.canonicalDraftJson, inlinePrior.canonicalDraftJson);
assert.equal(inlineRoot.draftHash, inlinePrior.draftHash);
assert.equal(JSON.parse(inlineRoot.canonicalDraftJson).componentStatesHash,
  JSON.parse(inlinePrior.canonicalDraftJson).componentStatesHash,
  "mixed E1/M1 renewal retains the existing raw component and missing-child canonical commitments");
assert.deepEqual(inlineRevalidations.slots.slice(-4), [20n, 20n, 21n, 21n],
  "mixed E1/M1 renewal revalidates at the advanced fresh evidence slot");
const changedExecutionPool = { ...inlineRootResume.compositeCreateClassicPool as MimirBetaEligiblePool,
  minLiquidityNative: (inlineRootResume.compositeCreateClassicPool as MimirBetaEligiblePool).minLiquidityNative + 1n };
const changedExecution = await creationFixture(1, [creator], "composite", addr(9), {
  ...inlineRootResume, compositeCreateClassicPool: changedExecutionPool, freshEvidenceSlot: 21n,
  preserveDraftPoolEvidence: true,
});
assert.notDeepEqual(changedExecution.next!.review.instructions, inlineRoot.next!.review.instructions,
  "preserving draft evidence never freezes changed capacity in execution instructions");
inlineRoot = await creationFixture(1, [creator], "composite", addr(9), inlineRootResume);
inlineRootResume = { ...inlineRootResume, compositeCreateClassicPool: inlineRoot.selectedPools![0]! };
const inlineRootDraft = inlineRoot.draftHash;
assert.deepEqual(JSON.parse(inlineRoot.canonicalDraftJson).topology,
  { finalAssemblyStart: "1", existingReadinessStep: false, stagedPrefixReadiness: false, stagedConfiguration: false });
assert.deepEqual(inlineRoot.plan.steps.map(({ stepId }) => stepId),
  ["composite:classic-activate:1", "composite:activate"]);
const inlineChildReceipt = await signedStageReceipt(inlineRoot.next!);
const inlineChildObservation = { state: "finalized" as const, stepId: inlineChildReceipt.stepId,
  signature: inlineChildReceipt.signature, observedSlot: compositeFinalizedSlot, accountContextSlot: compositeFinalizedSlot,
  messageHash: inlineChildReceipt.messageHash, evidenceHash: "3".repeat(64),
  writes: inlineChildReceipt.reviewedStep.step.expectedWrites.map((write, index) => ({ index, address: write.address,
    kind: write.proof.kind, evidenceHash: "4".repeat(64) })) };
const inlineRootOmitted = await creationFixture(1, [creator], "composite", addr(9), {
  ...inlineRootResume, receipts: [inlineChildReceipt], observations: [inlineChildObservation],
  preserveDraftPoolEvidence: undefined,
});
const inlineRootPreserved = await creationFixture(1, [creator], "composite", addr(9), {
  ...inlineRootResume, receipts: [inlineChildReceipt], observations: [inlineChildObservation],
  preserveDraftPoolEvidence: true,
});
assert.equal(inlineRootPreserved.draftHash, inlineRootOmitted.draftHash,
  "a committed prefix preserves lineage whether the renewal flag is true or omitted");
assert.equal(inlineRootPreserved.next!.review.draftHash, inlineRootOmitted.next!.review.draftHash);
inlineRoot = inlineRootPreserved;
assert.equal(inlineRoot.draftHash, inlineRootDraft);
assert.equal(inlineRoot.next!.step.stepId, "composite:activate");
assert.deepEqual(inlineRoot.next!.step.prerequisiteStepIds, ["composite:classic-activate:1"]);
assert.deepEqual(inlineRoot.next!.transaction.requiredSigners, [creator, asset]);
const inlineRootReceipt = await signedStageReceipt(inlineRoot.next!);
const inlineRootObservation = { state: "finalized" as const, stepId: inlineRootReceipt.stepId,
  signature: inlineRootReceipt.signature, observedSlot: compositeFinalizedSlot, accountContextSlot: compositeFinalizedSlot,
  messageHash: inlineRootReceipt.messageHash, evidenceHash: "5".repeat(64),
  writes: inlineRootReceipt.reviewedStep.step.expectedWrites.map((write, index) => ({ index, address: write.address,
    kind: write.proof.kind, evidenceHash: "6".repeat(64) })) };
inlineRoot = await creationFixture(1, [creator], "composite", addr(9), {
  ...inlineRootResume, sentinelOrdinary: undefined,
  receipts: [inlineChildReceipt, inlineRootReceipt], observations: [inlineChildObservation, inlineRootObservation],
});
assert.equal(inlineRoot.draftHash, inlineRootDraft);
assert.deepEqual(JSON.parse(inlineRoot.canonicalDraftJson).topology,
  { finalAssemblyStart: "1", existingReadinessStep: false, stagedPrefixReadiness: false, stagedConfiguration: false });
assert.deepEqual(inlineRoot.plan.steps.map(({ stepId }) => stepId),
  ["composite:classic-activate:1", "composite:activate"]);
assert.equal(inlineRoot.reconciliation.action, "complete");
assert.equal(inlineRoot.next, null);

const mixedN5ConverterPools: MimirBetaEligiblePool[] = Array.from({ length: 5 }, (_, index) => ({
  ...r35BasePool, pool: addr(250 + index), baseMint: nativeSolMint, quoteMint: addr(2),
  canonicalMint0: nativeSolMint, canonicalMint1: addr(2), canonicalPairKey: `mixed-n5-sol-converter-${index}`,
  descriptorId: `mixed-n5-sol-converter-${index}`, descriptorHash: (index + 100).toString(16).padStart(64, "0"),
  evidenceHash: (index + 110).toString(16).padStart(64, "0"), baseVault: addr(260 + index), quoteVault: addr(270 + index),
  creation: { ...r35BasePool.creation, adapterType: 7, adapterVersion: 0, bindingVariant: "direct",
    staticAccounts: [{ role: "base-vault", address: addr(260 + index) }, { role: "quote-vault", address: addr(270 + index) },
      { role: "pool", address: addr(250 + index) }] },
}));
const mixedN5Components: MimirBetaCompositeComponentInput[] = [];
const mixedN5Resume: NonNullable<Parameters<typeof creationFixture>[4]> = { successfulCompositeActivation: true,
  existingSentinelPools: mixedN5ConverterPools, useExistingSentinelConversion: true, solQuotedComponent: true,
  maxComponentSnapshotAgeSlots: 150, componentInputCapture: mixedN5Components };
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), mixedN5Resume), code("TRANSACTION_TOO_LARGE"),
  "a converter that cannot fit beside the root publication is never staged into an earlier readiness transaction");

const mixedFiveComponents: MimirBetaCompositeComponentInput[] = [];
const mixedFiveTransferredOwner = addr(98);
let mixedFiveResume: NonNullable<Parameters<typeof creationFixture>[4]> = { successfulCompositeActivation: true as const,
  compositeCreateClassicPool: { ...r35Pools[0]!, baseMint: addr(65) },
  compositeCreateClassicIndex: 4, sentinelOrdinary: true as const, maxComponentSnapshotAgeSlots: 150,
  componentInputCapture: mixedFiveComponents };
let mixedFive = await creationFixture(1, [creator], "composite", addr(9), mixedFiveResume);
mixedFiveResume = { ...mixedFiveResume, compositeCreateClassicPool: mixedFive.selectedPools![0]! };
assert.deepEqual(mixedFive.plan.steps.map(({ stepId }) => stepId),
  ["composite:classic-activate:4", "composite:configure", "composite:activate"]);
assert.deepEqual(JSON.parse(mixedFive.canonicalDraftJson).topology,
  { finalAssemblyStart: "1", existingReadinessStep: false, stagedPrefixReadiness: false, stagedConfiguration: true });
const mixedFiveDraft = mixedFive.draftHash;
const mixedFiveChildReceipt = await signedStageReceipt(mixedFive.next!);
const mixedFiveChildObservation = { state: "finalized" as const, stepId: mixedFiveChildReceipt.stepId,
  signature: mixedFiveChildReceipt.signature, observedSlot: compositeFinalizedSlot, accountContextSlot: compositeFinalizedSlot,
  messageHash: mixedFiveChildReceipt.messageHash, evidenceHash: "e".repeat(64),
  writes: mixedFiveChildReceipt.reviewedStep.step.expectedWrites.map((write, index) => ({ index, address: write.address,
    kind: write.proof.kind, evidenceHash: "f".repeat(64) })) };
mixedFive = await creationFixture(1, [creator], "composite", addr(9), {
  ...mixedFiveResume, slot: compositeFinalizedSlot, finalizedClassicOwnerOverride: mixedFiveTransferredOwner,
  receipts: [mixedFiveChildReceipt], observations: [mixedFiveChildObservation],
});
assert.equal(mixedFive.draftHash, mixedFiveDraft);
assert.deepEqual(mixedFive.plan.steps.map(({ stepId }) => stepId),
  ["composite:classic-activate:4", "composite:configure", "composite:activate"]);
assert.equal(mixedFive.next!.step.stepId, "composite:configure");
assert.deepEqual(mixedFive.next!.transaction.requiredSigners, [creator, asset]);
assert.deepEqual(mixedFive.next!.review.instructions.map((instruction) => fromBase64(instruction.dataBase64)[0]), [177, 14, 236, 81]);
const mixedFiveTag81 = decodeMimirInstructions(base64(mixedFive.next!.transaction.serializedTransaction))
  .find(({ data }) => data[0] === 81)!;
const mixedFiveTransferredOwnerMetaIndex = 16 + 5 + 1 + 4 * 3 + 2;
assert.equal(mixedFiveTag81.accounts[mixedFiveTransferredOwnerMetaIndex], mixedFiveTransferredOwner,
  "tag81 pays the finalized Classic's current Core owner");
assert.notEqual(mixedFiveTag81.accounts[mixedFiveTransferredOwnerMetaIndex], creator,
  "tag81 does not pay the stale creator for that Classic");
const mixedFiveOwnerCredit = mixedFive.next!.step.expectedWrites.find(({ address, proof }) =>
  address === mixedFiveTransferredOwner && proof.kind === "lamports");
assert.equal(mixedFiveOwnerCredit?.proof.kind === "lamports" ? mixedFiveOwnerCredit.proof.programDeltaLamports : null,
  8_000_000n, "review proves the transferred owner receives the 8m source fee");
const mixedFivePayerDebit = mixedFive.next!.step.expectedWrites.find(({ address, proof }) =>
  address === creator && proof.kind === "lamports");
assert.ok(mixedFivePayerDebit?.proof.kind === "lamports" && mixedFivePayerDebit.proof.programDeltaLamports < 0n);
const mixedFiveNonPayerDelta = mixedFive.next!.step.expectedWrites.reduce((sum, write) => {
  if (write.address === creator) return sum;
  if (write.proof.kind === "lamports") return sum + write.proof.programDeltaLamports;
  if (write.proof.kind === "account") return sum + (write.proof.after.exists ? write.proof.after.lamports : 0n) - write.proof.before.lamports;
  return sum;
}, 0n);
assert.equal(mixedFivePayerDebit.proof.kind === "lamports" ? mixedFivePayerDebit.proof.programDeltaLamports : null,
  -mixedFiveNonPayerDelta, "reviewed payer debit balances all exact non-payer deltas");
const mixedFiveConfigureReceipt = await signedStageReceipt(mixedFive.next!);
const mixedFiveConfigureObservation = { state: "finalized" as const, stepId: mixedFiveConfigureReceipt.stepId,
  signature: mixedFiveConfigureReceipt.signature, observedSlot: compositeFinalizedSlot, accountContextSlot: compositeFinalizedSlot,
  messageHash: mixedFiveConfigureReceipt.messageHash, evidenceHash: "1".repeat(64),
  writes: mixedFiveConfigureReceipt.reviewedStep.step.expectedWrites.map((write, index) => ({ index, address: write.address,
    kind: write.proof.kind, evidenceHash: "2".repeat(64) })) };
mixedFive = await creationFixture(1, [creator], "composite", addr(9), {
  ...mixedFiveResume, slot: compositeSimulationSlot + 180n,
  finalizedClassicOwnerOverride: mixedFiveTransferredOwner,
  receipts: [mixedFiveChildReceipt, mixedFiveConfigureReceipt],
  observations: [mixedFiveChildObservation, mixedFiveConfigureObservation],
});
assert.equal(mixedFive.draftHash, mixedFiveDraft);
assert.deepEqual(mixedFive.plan.steps.map(({ stepId }) => stepId),
  ["composite:classic-activate:4", "composite:configure", "composite:activate"]);
assert.equal(mixedFive.next!.step.stepId, "composite:activate");
assert.equal(mixedFive.next!.review.draftHash, mixedFiveDraft);
assert.deepEqual(mixedFive.next!.transaction.requiredSigners, [creator]);
assert.deepEqual(mixedFive.next!.review.instructions.map((instruction) => fromBase64(instruction.dataBase64)[0]),
  [77, 77, 77, 77, 77, 65]);
assert.equal(mixedFive.next!.step.expectedWrites.filter((write) => write.proof.kind === "spl-token-burn-checked").length, 0);
const mixedChildCreates = new Set(mixedFiveChildReceipt.reviewedStep.step.expectedWrites.flatMap((write) =>
  write.proof.kind === "account" && write.proof.transition === "create" ? [write.address] : []));
assert.equal(mixedFive.next!.step.expectedWrites.some((write) => write.proof.kind === "account" &&
  write.proof.transition === "create" && mixedChildCreates.has(write.address)), false,
  "root does not recreate any finalized child account");
assert.equal((await authenticateMimirBetaReviewedStep(mixedFiveConfigureReceipt)).review.draftHash, mixedFiveDraft);

const activationFeeSimulation = { addresses: [] as Address[], accounts: [] as Array<{
  owner: Address; executable: boolean; lamports: bigint; data: Uint8Array;
} | null> };
const activatedComposite = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, componentCount: 2, simulationCapture: activationFeeSimulation,
});
assert.equal(activatedComposite.next?.step.stepId, "composite:activate");
assert.equal(activatedComposite.plan.displayName, common.displayName);
assert.equal(activatedComposite.next!.review.displayName, common.displayName);
assert.equal(activatedComposite.next!.transaction.instructions.length, 7);
assert.ok(activatedComposite.next!.transaction.packet.fitsPacketLimit, "N2 fee-tail transaction fits the complete TxV1 packet limit");
assert.equal(decodeMimirInstructions(base64(activatedComposite.next!.transaction.serializedTransaction))
  .find(({ data }) => data[0] === 81)?.accounts.length, 25, "N2 tag81 carries Treasury plus three metas per component");
assert.equal(activatedComposite.next!.review.instructions.filter((instruction) => fromBase64(instruction.dataBase64)[0] === 77).length, 2,
  "fresh fitting C2 final still fixes demanded refresh intent before review");
const oneComponentComposite = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, componentCount: 1,
});
assert.equal(oneComponentComposite.next?.step.stepId, "composite:activate");
assert.equal(decodeMimirInstructions(base64(oneComponentComposite.next!.transaction.serializedTransaction))
  .find(({ data }) => data[0] === 81)?.accounts.length, 21, "N1 tag81 keeps its per-component account roles");
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), { componentCount: 0 }), code("POOL_COUNT_OUT_OF_RANGE"));
const rootOnlyInlineRefresh = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, componentCount: 2, slot: 156n, existingReadySlot: 5n, maxComponentSnapshotAgeSlots: 150,
});
assert.deepEqual(rootOnlyInlineRefresh.plan.steps.map(({ stepId }) => stepId), ["composite:activate"]);
assert.equal(rootOnlyInlineRefresh.next!.step.stepId, "composite:activate");
assert.equal(rootOnlyInlineRefresh.next!.review.instructions.filter((instruction) => fromBase64(instruction.dataBase64)[0] === 77).length, 2,
  "root-only initial plan keeps required inline readiness without synthesizing generation 1");
const stagedConfiguration = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, sentinelOrdinary: true, maxComponentSnapshotAgeSlots: 150,
});
assert.deepEqual(stagedConfiguration.plan.steps.map(({ stepId }) => stepId), ["composite:configure", "composite:activate"]);
assert.equal(stagedConfiguration.next!.step.stepId, "composite:configure");
assert.deepEqual(stagedConfiguration.next!.transaction.requiredSigners, [creator, asset]);
assert.deepEqual(stagedConfiguration.next!.review.instructions.map((instruction) => fromBase64(instruction.dataBase64)[0]), [177, 14, 236, 81]);
assert.equal(stagedConfiguration.next!.step.expectedWrites.filter((write) => write.proof.kind === "spl-token-burn-checked").length, 1);
const configureReceipt = await signedStageReceipt(stagedConfiguration.next!);
const configureObservation = { state: "finalized" as const, stepId: configureReceipt.stepId,
  signature: configureReceipt.signature, observedSlot: compositeFinalizedSlot, accountContextSlot: compositeFinalizedSlot,
  messageHash: configureReceipt.messageHash, evidenceHash: "9".repeat(64),
  writes: configureReceipt.reviewedStep.step.expectedWrites.map((write, index) => ({ index, address: write.address,
    kind: write.proof.kind, evidenceHash: "8".repeat(64) })) };
const configuredRecoverySimulation = { addresses: [] as Address[], accounts: [] as Array<{
  owner: Address; executable: boolean; lamports: bigint; data: Uint8Array;
} | null> };
const configuredRecoveryQueries: string[] = [];
const configuredRecovery = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, sentinelOrdinary: true, configuredRecovery: true,
  configuredStateReceipt: configureReceipt, maxComponentSnapshotAgeSlots: 150, slot: compositeFinalizedSlot,
  simulationCapture: configuredRecoverySimulation, discoveryQueries: configuredRecoveryQueries,
  blankDiscoveryWinner: { ...liveCapacityPool, pool: addr(299) },
});
assert.ok(configuredRecoveryQueries.length > 0 && !configuredRecoveryQueries.includes(""),
  "configured recovery reloads existing closures through exact-address lookups only");
const configuredRecoveryResult = configuredRecovery as MimirBetaPreparedConfiguredCompositeActivation;
assert.deepEqual(configuredRecovery.plan.steps.map(({ stepId }) => stepId), ["composite:activate"]);
assert.equal(configuredRecovery.next?.step.stepId, "composite:activate");
assert.deepEqual(configuredRecovery.next!.transaction.requiredSigners, [creator]);
assert.equal(configuredRecoveryResult.provenance.source, "finalized-configured-accounts");
assert.equal(configuredRecoveryResult.provenance.configureTransactionStatus, "unknown");
assert.equal(configuredRecoveryResult.provenance.accountContextSlot, compositeFinalizedSlot);
const recoveredInstructions = configuredRecovery.next!.review.instructions.map((instruction) => fromBase64(instruction.dataBase64));
assert.equal(recoveredInstructions.at(-1)?.[0], 65, "configured-account recovery terminates with payer-only tag65");
assert.equal(recoveredInstructions.some((data) => data[0] === 81), false, "recovery does not repeat Composite configuration");
assert.equal(recoveredInstructions.some((data) => data[0] === 15), false, "recovery never burns collateral again");
assert.equal(configuredRecovery.next!.step.expectedWrites.filter((write) => write.proof.kind === "spl-token-burn-checked").length, 0);
for (const recoveryMismatch of [
  { componentQuantityX64: 2n },
  { ticker: "QNC4X27" },
  { identityAsset: addr(61) },
]) {
  await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), {
    successfulCompositeActivation: true, sentinelOrdinary: true, configuredRecovery: true,
    configuredStateReceipt: configureReceipt, recoveryIntent: recoveryMismatch, maxComponentSnapshotAgeSlots: 150,
  }), (error: unknown) => error instanceof MimirBetaError);
}
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, sentinelOrdinary: true, configuredRecovery: true,
  configuredStateReceipt: configureReceipt, configuredCoreOwnerOverride: addr(95), maxComponentSnapshotAgeSlots: 150,
}), code("IDENTITY_UNVERIFIED"));
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, sentinelOrdinary: true, configuredRecovery: true,
  configuredStateReceipt: configureReceipt, configuredLockBindingMismatch: true, slot: compositeFinalizedSlot,
  maxComponentSnapshotAgeSlots: 150,
}), code("ACCOUNT_MALFORMED"));
const recoveredActivationReceipt = await signedStageReceipt(configuredRecovery.next!);
const fabricatedFinalizedObservation = { state: "finalized" as const, stepId: recoveredActivationReceipt.stepId,
  signature: recoveredActivationReceipt.signature, observedSlot: compositeFinalizedSlot, accountContextSlot: compositeFinalizedSlot,
  messageHash: recoveredActivationReceipt.messageHash, evidenceHash: "a".repeat(64),
  writes: recoveredActivationReceipt.reviewedStep.step.expectedWrites.map((write, index) => ({ index, address: write.address,
    kind: write.proof.kind, evidenceHash: "b".repeat(64) })) };
const recoveredActivationPending = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, sentinelOrdinary: true, configuredRecovery: true,
  configuredStateReceipt: configureReceipt, receipts: [recoveredActivationReceipt], observations: [fabricatedFinalizedObservation],
  slot: compositeFinalizedSlot, maxComponentSnapshotAgeSlots: 150,
});
assert.equal(recoveredActivationPending.reconciliation.action, "await-finality");
assert.equal(recoveredActivationPending.next, null, "reloaded activation receipt waits through normal reconciliation");
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, sentinelOrdinary: true, configuredRecovery: true, configuredRootPresent: true,
  configuredStateReceipt: configureReceipt, receipts: [recoveredActivationReceipt], observations: [fabricatedFinalizedObservation],
  slot: compositeFinalizedSlot, maxComponentSnapshotAgeSlots: 150,
}), code("RECONCILIATION_CONFLICT"), "caller-supplied finalized observations cannot authorize a present root");
const recoveryConfigData = configureReceipt.reviewedStep.review.instructions.map((instruction) => fromBase64(instruction.dataBase64))
  .find((data) => data[0] === 81)!.subarray(1, 657);
const finalizedActivation = finalizedActivationRpc(configuredRecovery.next!, recoveredActivationReceipt,
  { addresses: [...configuredRecoverySimulation.addresses, configuredRecovery.next!.review.feed],
    accounts: [...configuredRecoverySimulation.accounts, { owner: configuredRecovery.next!.review.programId, executable: false, lamports: 1n, data: recoveryConfigData }] },
  compositeFinalizedSlot, compositeSimulationUnixTs);
const verifiedFinalRecovery = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, sentinelOrdinary: true, configuredRecovery: true, configuredRootPresent: true,
  configuredStateReceipt: configureReceipt, receipts: [recoveredActivationReceipt], slot: compositeFinalizedSlot,
  maxComponentSnapshotAgeSlots: 150, reconciliationRpc: finalizedActivation.rpc,
});
assert.equal(verifiedFinalRecovery.reconciliation.action, "complete");
assert.equal(verifiedFinalRecovery.next, null, "the actual receipt verifier accepts the matching finalized activation and exact writes");
assert.deepEqual(finalizedActivation.calls, { transactions: 1, accountReads: 1 });
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, sentinelOrdinary: true, configuredRecovery: true,
  configuredStateReceipt: configureReceipt, receipts: [recoveredActivationReceipt], slot: compositeFinalizedSlot,
  maxComponentSnapshotAgeSlots: 150, reconciliationRpc: finalizedActivation.rpc,
}), code("RECONCILIATION_CONFLICT"), "a verified finalized activation conflicts with an absent root snapshot");
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, sentinelOrdinary: true, configuredRecovery: true,
  configuredStateReceipt: configureReceipt, receipts: [recoveredActivationReceipt], slot: compositeSimulationSlot,
  maxComponentSnapshotAgeSlots: 150, reconciliationRpc: finalizedActivation.rpc,
}), code("RPC_CONTEXT_MISMATCH"), "configured admission cannot regress below verified transaction/account context");
const configurePending = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, sentinelOrdinary: true, maxComponentSnapshotAgeSlots: 150,
  receipts: [configureReceipt], observations: [{ state: "pending", stepId: configureReceipt.stepId, signature: configureReceipt.signature }],
});
assert.equal(configurePending.reconciliation.action, "await-finality", "configure alone is never globally complete");
assert.equal(configurePending.next, null);
const finalAfterConfigure = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, sentinelOrdinary: true, maxComponentSnapshotAgeSlots: 150,
  receipts: [configureReceipt], observations: [configureObservation],
});
const stagedFinalSimulationCapture = { addresses: [] as Address[], accounts: [] as Array<{
  owner: Address; executable: boolean; lamports: bigint; data: Uint8Array;
} | null> };
const finalAfter180Slots = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, sentinelOrdinary: true, slot: compositeSimulationSlot + 180n,
  existingReadySlot: compositeSimulationSlot, maxComponentSnapshotAgeSlots: 150,
  receipts: [configureReceipt], observations: [configureObservation], simulationCapture: stagedFinalSimulationCapture,
});
assert.equal(finalAfterConfigure.draftHash, stagedConfiguration.draftHash);
assert.equal(finalAfter180Slots.draftHash, stagedConfiguration.draftHash);
assert.equal(finalAfterConfigure.next!.step.stepId, "composite:activate");
assert.equal(finalAfter180Slots.next!.step.stepId, "composite:activate");
assert.equal(finalAfter180Slots.reconciliation.action, "review-next-step");
assert.deepEqual(finalAfter180Slots.next!.transaction.requiredSigners, [creator]);
assert.equal(finalAfter180Slots.next!.review.stepIntentHash, finalAfterConfigure.next!.review.stepIntentHash);
assert.equal(finalAfter180Slots.next!.review.expectedWritesHash, finalAfterConfigure.next!.review.expectedWritesHash);
assert.deepEqual(finalAfter180Slots.next!.review.instructions.map((instruction) => ({
  programAddress: instruction.programAddress, accounts: instruction.accounts, dataBase64: instruction.dataBase64,
})), finalAfterConfigure.next!.review.instructions.map((instruction) => ({
  programAddress: instruction.programAddress, accounts: instruction.accounts, dataBase64: instruction.dataBase64,
})), "+180 slots preserves exact demanded refresh and root instruction intent");
assert.deepEqual(finalAfter180Slots.next!.review.instructions.map((instruction) => fromBase64(instruction.dataBase64)[0]),
  [77, 77, 77, 77, 77, 65]);
const configuredCollateralLock = configureReceipt.reviewedStep.step.expectedWrites.find((write) =>
  write.description === "create composite collateral lock")!;
const stagedFinalMessage = getCompiledTransactionMessageDecoder().decode(finalAfter180Slots.next!.transaction.serializedMessage);
assert.equal(stagedFinalMessage.version, 1);
if (stagedFinalMessage.version !== 1) throw new Error("expected staged final TxV1");
const stagedFinalWritable = new Set(stagedFinalMessage.staticAccounts.filter((_, index) => index < stagedFinalMessage.header.numSignerAccounts
  ? index < stagedFinalMessage.header.numSignerAccounts - stagedFinalMessage.header.numReadonlySignerAccounts
  : index < stagedFinalMessage.staticAccounts.length - stagedFinalMessage.header.numReadonlyNonSignerAccounts));
assert.ok(finalAfter180Slots.next!.step.expectedWrites.every((write) => stagedFinalWritable.has(write.address)),
  "every staged-final expected proof address is compiled writable before signing");
assert.equal(finalAfter180Slots.next!.step.expectedWrites.some((write) => write.address === configuredCollateralLock.address), false,
  "immutable configured collateral lock is omitted from staged-final expected writes");
assert.equal(stagedFinalMessage.staticAccounts.includes(configuredCollateralLock.address), false,
  "immutable configured collateral lock is omitted from the staged-final transaction");
assert.equal(finalAfter180Slots.next!.review.instructions.at(-1)?.accounts[1]?.address,
  finalAfter180Slots.next!.step.expectedWrites.find((write) => write.proof.kind === "account" && write.proof.after.exists &&
    write.proof.after.data.kind === "sdk-codec" && write.proof.after.data.codec === "composite-snapshot-v1")?.address,
  "root65 is exactly last and bound to the reviewed Composite snapshot");
assert.equal(finalAfter180Slots.next!.step.expectedWrites.filter((write) => write.proof.kind === "spl-token-burn-checked").length, 0,
  "staged final never burns a second time");
const stagedFinalInstructions = finalAfter180Slots.next!.review.instructions;
for (const invalidRootInstructions of [
  [...stagedFinalInstructions.slice(0, -1), stagedFinalInstructions[0]!],
  [stagedFinalInstructions.at(-1)!, ...stagedFinalInstructions.slice(1)],
  [stagedFinalInstructions.at(-1)!, ...stagedFinalInstructions.slice(1, -1), stagedFinalInstructions[0]!],
]) {
  const invalidRootReviewBase = { ...finalAfter180Slots.next!.review, instructions: invalidRootInstructions };
  const invalidRootReview = await createReviewHash(invalidRootReviewBase);
  const invalidRootReceipt = await signedStageReceipt({
    ...finalAfter180Slots.next!, review: invalidRootReviewBase, ...invalidRootReview,
  });
  await assert.rejects(() => authenticateMimirBetaReviewedStep(invalidRootReceipt), code("RECEIPT_MISMATCH"));
}
const rootReceipt = await signedStageReceipt(finalAfter180Slots.next!);
const stagedFinalSignatureBytes = Uint8Array.from(bs58.decode(rootReceipt.signature));
const stagedFinalSignedBytes = finalAfter180Slots.next!.transaction.serializedTransaction.slice();
stagedFinalSignedBytes.set(stagedFinalSignatureBytes, finalAfter180Slots.next!.transaction.serializedMessage.length);
const stagedFinalProofs = new Map(finalAfter180Slots.next!.step.expectedWrites.map((write) => [write.address, write] as const));
const stagedFinalPreBalances = stagedFinalMessage.staticAccounts.map((address, index) => {
  const write = stagedFinalProofs.get(address);
  return index === 0 ? 10_000n : write?.proof.kind === "account" ? write.proof.before.lamports : 10n;
});
const stagedFinalPostBalances = stagedFinalMessage.staticAccounts.map((address, index) => {
  const write = stagedFinalProofs.get(address); const pre = stagedFinalPreBalances[index]!;
  if (write?.proof.kind === "account") return write.proof.after.exists ? write.proof.after.lamports : 0n;
  return write?.proof.kind === "lamports" ? pre + write.proof.programDeltaLamports : pre;
});
const stagedFinalNonPayerDelta = stagedFinalPostBalances.slice(1).reduce((sum, balance, index) =>
  sum + balance - stagedFinalPreBalances[index + 1]!, 0n);
stagedFinalPostBalances[0] = stagedFinalPreBalances[0]! - stagedFinalNonPayerDelta - 1n;
const stagedFinalTransaction = decodeMimirBetaFinalizedTransactionResponse(rootReceipt.signature, {
  slot: Number(compositeSimulationSlot + 180n), blockTime: Number(compositeFinalizedBlockTime), version: 1,
  transaction: [base64(stagedFinalSignedBytes), "base64"], meta: {
    err: null, fee: 1, preBalances: stagedFinalPreBalances.map(Number), postBalances: stagedFinalPostBalances.map(Number),
    preTokenBalances: [], postTokenBalances: [], loadedAddresses: { writable: [], readonly: [] }, innerInstructions: null,
  },
});
assert.ok(stagedFinalTransaction);
const stagedFinalConfig = finalAfter180Slots.next!.review.feed;
const stagedFinalProofAddresses = [...stagedFinalProofs.keys(), stagedFinalConfig];
const stagedFinalPostAccounts = stagedFinalProofAddresses.map((address) => {
  if (address === stagedFinalConfig) {
    return { address, owner: finalAfter180Slots.next!.review.programId, executable: false, lamports: 1n, data: recoveryConfigData };
  }
  const captureIndex = stagedFinalSimulationCapture.addresses.indexOf(address);
  const account = stagedFinalSimulationCapture.accounts[captureIndex];
  assert.ok(account, `missing staged-final simulation account ${address}`);
  return { address, ...account, lamports: stagedFinalPostBalances[stagedFinalMessage.staticAccounts.indexOf(address)]! };
});
await assert.rejects(() => verifyMimirBetaFinalizedReceiptEvidence({ receipt: rootReceipt,
  preparedStep: finalAfter180Slots.next!, transaction: stagedFinalTransaction!, postAccounts: { slot: compositeSimulationSlot + 180n,
    addresses: stagedFinalProofAddresses.slice(0, -1), value: stagedFinalPostAccounts.slice(0, -1) } }), /address-bound/);
const stagedFinalVerified = await verifyMimirBetaFinalizedReceiptEvidence({ receipt: rootReceipt,
  preparedStep: finalAfter180Slots.next!, transaction: stagedFinalTransaction!,
  postAccounts: { slot: compositeSimulationSlot + 180n, addresses: stagedFinalProofAddresses, value: stagedFinalPostAccounts } });
assert.equal(stagedFinalVerified.state, "finalized", "real staged-final TxV1 evidence verifies without collateral lock");
await assert.rejects(() => verifyMimirBetaFinalizedReceiptEvidence({ receipt: rootReceipt,
  preparedStep: finalAfter180Slots.next!, transaction: stagedFinalTransaction!, postAccounts: {
    slot: compositeSimulationSlot + 180n, addresses: stagedFinalProofAddresses,
    value: stagedFinalPostAccounts.map((account, index) => index === 0 ? null : account),
  } }), /postcondition mismatch/);
const rootObservation = { state: "finalized" as const, stepId: rootReceipt.stepId, signature: rootReceipt.signature,
  observedSlot: compositeSimulationSlot + 180n, accountContextSlot: compositeSimulationSlot + 180n,
  messageHash: rootReceipt.messageHash, evidenceHash: "5".repeat(64),
  writes: rootReceipt.reviewedStep.step.expectedWrites.map((write, index) => ({ index, address: write.address,
    kind: write.proof.kind, evidenceHash: "4".repeat(64) })) };
const fullComplete = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, sentinelOrdinary: true, slot: compositeSimulationSlot + 180n,
  maxComponentSnapshotAgeSlots: 150, receipts: [configureReceipt, rootReceipt],
  observations: [configureObservation, rootObservation],
});
assert.equal(fullComplete.reconciliation.action, "complete");
assert.equal(fullComplete.next, null, "full completion hydrates after finalized root");
for (const invalidResume of [
  { receipts: [rootReceipt], observations: [rootObservation] },
  { receipts: [configureReceipt], observations: [{ state: "pending" as const, stepId: configureReceipt.stepId, signature: configureReceipt.signature }] },
]) {
  const calls = { blockhash: 0, simulation: 0 };
  const resumed = await creationFixture(1, [creator], "composite", addr(9), {
    successfulCompositeActivation: true, sentinelOrdinary: true, maxComponentSnapshotAgeSlots: 150,
    ...invalidResume, preparationCalls: calls,
  }).catch((error) => error);
  assert.ok(resumed instanceof MimirBetaError || resumed.next === null, "missing/nonfinalized configure fails closed before final preparation");
  assert.equal(calls.simulation, 0);
}
assert.match(activatedComposite.canonicalDraftJson, /"displayName":"Composite Index"/);
const compositeFeeVault = activatedComposite.next!.step.expectedWrites.find(
  (write) => write.description === "create composite fee vault")!;
const compositeLock = activatedComposite.next!.step.expectedWrites.find(
  (write) => write.description === "create composite collateral lock")!;
const treasuryFee = activatedComposite.next!.step.expectedWrites.find(
  (write) => write.address === addr(44) && write.proof.kind === "lamports")!;
const componentOwnerFee = activatedComposite.next!.step.expectedWrites.find(
  (write) => write.address === addr(95) && write.proof.kind === "lamports")!;
assert.equal(compositeFeeVault.proof.kind === "account" && compositeFeeVault.proof.after.exists
  ? compositeFeeVault.proof.after.lamports : null, 801n);
assert.equal(compositeLock.proof.kind === "account" && compositeLock.proof.after.exists
  ? compositeLock.proof.after.lamports : null, 1n);
assert.equal(componentOwnerFee.proof.kind === "lamports" ? componentOwnerFee.proof.programDeltaLamports : null, 16_000_000n,
  "N2 coalesces both 8m owner payouts to the authenticated current owner");
const missingOwnerIndex = activationFeeSimulation.addresses.indexOf(addr(95));
assert.ok(missingOwnerIndex >= 0);
assert.deepEqual(activationFeeSimulation.accounts[missingOwnerIndex], { owner: MIMIR_BETA_SYSTEM_PROGRAM_ID,
  executable: false, lamports: 16_000_000n, data: new Uint8Array() },
  "two transfers create the initially absent system account for the live component owner");
assert.equal(treasuryFee.proof.kind === "lamports" ? treasuryFee.proof.programDeltaLamports : null, 24_000_200n,
  "N2 activation Treasury receives 7m/component plus 10m creation and the configured 200-lamport refresh share");
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), { successfulCompositeActivation: true,
  componentCount: 2, feeTreasuryPostLamports: 211n }),
  /Composite activation owner\/Treasury payment delta differs from fixed policy/);
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, sentinelOrdinary: true, maxComponentSnapshotAgeSlots: 150,
  receipts: [configureReceipt], observations: [configureObservation], feeVaultPostLamports: 802n,
  feeTreasuryPostLamports: 209n,
}), /composite refresh fee split differs/, "staged final rejects a wrong 801/199 owner/treasury split");
const displayNameWrite = activatedComposite.next!.step.expectedWrites.find(
  (write) => write.description === "create immutable identity display name")!;
assert.equal(displayNameWrite.dataLengthAfter, 332);
assert.equal(displayNameWrite.proof.kind === "account" && displayNameWrite.proof.after.exists &&
  displayNameWrite.proof.after.data.kind === "sdk-codec" ? displayNameWrite.proof.after.data.codec : null, "identity-display-name-v1");
const renamedComposite = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, displayName: "Renamed Index", componentCount: 2,
});
const twoComponentComposite = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, componentCount: 2,
});
assert.equal(twoComponentComposite.next!.transaction.instructions.length, 7, "Composite N=2 remains one fused ready step");
assert.notEqual(renamedComposite.draftHash, twoComponentComposite.draftHash);
assert.notEqual(renamedComposite.next!.reviewHash, twoComponentComposite.next!.reviewHash);
assert.notEqual(renamedComposite.next!.transaction.messageHash, twoComponentComposite.next!.transaction.messageHash);
assert.notEqual(renamedComposite.next!.review.expectedWritesHash, twoComponentComposite.next!.review.expectedWritesHash);
const staleNameReceipt = await signedStageReceipt(twoComponentComposite.next!);
const resumedComposite = await creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, componentCount: 2, receipts: [staleNameReceipt],
});
assert.equal(resumedComposite.reconciliation.action, "await-finality", "nominal Composite resume remains green");
const forgedNameReviewBase = { ...twoComponentComposite.next!.review, displayName: "Forged Review" };
const forgedNameReview = await createReviewHash(forgedNameReviewBase);
const forgedNameReceipt = await signedStageReceipt({
  ...twoComponentComposite.next!, review: forgedNameReviewBase, ...forgedNameReview,
});
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, componentCount: 2, receipts: [forgedNameReceipt],
}), code("RECEIPT_MISMATCH"));
const forgedMetadataInstruction = await identityAdapter.buildSetImmutableDisplayName({
  asset, authority: creator, displayName: "Forged Metadata",
});
const forgedMetadataDataSha256 = hex(await sha256(forgedMetadataInstruction.data));
const forgedMetadataReviewBase = { ...twoComponentComposite.next!.review, instructions:
  twoComponentComposite.next!.review.instructions.map((instruction, index) => index === 2 ? {
    programAddress: forgedMetadataInstruction.programAddress, accounts: forgedMetadataInstruction.accounts,
    dataBase64: base64(forgedMetadataInstruction.data), dataSha256: forgedMetadataDataSha256,
  } : instruction) };
const forgedMetadataReview = await createReviewHash(forgedMetadataReviewBase);
const forgedMetadataReceipt = await signedStageReceipt({
  ...twoComponentComposite.next!, review: forgedMetadataReviewBase, ...forgedMetadataReview,
});
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, componentCount: 2, receipts: [forgedMetadataReceipt],
}), code("RECEIPT_MISMATCH"));
await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), {
  successfulCompositeActivation: true, componentCount: 2, displayName: "Renamed Index", receipts: [staleNameReceipt],
}), code("RECEIPT_MISMATCH"));
const compositeCollateralLock = activatedComposite.next!.step.expectedWrites.find(
  (write) => write.description === "create composite collateral lock")!;
assert.equal(compositeCollateralLock.proof.kind, "account");
if (compositeCollateralLock.proof.kind !== "account" || !compositeCollateralLock.proof.after.exists ||
  compositeCollateralLock.proof.after.data.kind !== "sdk-codec") throw new Error("composite collateral lock must use runtime codec");
assert.equal(compositeCollateralLock.proof.after.data.length, 160);
assert.equal(compositeCollateralLock.proof.after.data.codec, "mimir-exact-layout-v1");
assert.equal(activatedComposite.next!.review.simulation.contextSlot, compositeSimulationSlot);
assert.notEqual(compositeSimulationSlot, compositeFinalizedSlot);
assert.notEqual(compositeSimulationUnixTs, compositeFinalizedBlockTime);

const exactLockTransaction = await compileMimirBetaTransactionV1({ feePayer: creator,
  recentBlockhash: "11111111111111111111111111111111", lastValidBlockHeight: 99n,
  instructions: [{ programAddress: addr(10), accounts: [{ address: compositeCollateralLock.address,
    isSigner: false, isWritable: true }], data: Uint8Array.of(81) }] });
const exactLockWrites: readonly MimirBetaExpectedWrite[] = [compositeCollateralLock, {
  address: creator, effect: "lamports", ownerAfter: null, dataLengthAfter: null, discriminatorHex: null,
  description: "fee-normalized payer delta", proof: { kind: "lamports", programDeltaLamports: -1n },
}];
const exactLockWritesHash = await createExpectedWritesHash(exactLockWrites);
const exactLockStep: MimirBetaPlanStep = { stepId: "classic:source-append:0", stage: "mimir-create", ordinal: 0,
  prerequisiteStepIds: [], requiredSigners: exactLockTransaction.requiredSigners, expectedWrites: exactLockWrites };
const exactLockStepIntentHash = await createStepIntentHash({ draftHash: activatedComposite.draftHash,
  step: exactLockStep, expectedWritesHash: exactLockWritesHash });
const exactLockReviewBase = { schema: "mimir-beta-creation-review" as const, version: 1 as const,
  draftHash: activatedComposite.draftHash, stepId: exactLockStep.stepId, kind: "classic" as const,
  cluster: "localnet" as const, programId: addr(10), authority: creator, feedId: activatedComposite.plan.feedId,
  feed: activatedComposite.plan.feed, identityAsset: asset, ticker: common.ticker, displayName: null,
  requiredSigners: exactLockTransaction.requiredSigners,
  instructions: await Promise.all(exactLockTransaction.instructions.map(async (instruction) => ({
    programAddress: instruction.programAddress, accounts: instruction.accounts, dataBase64: base64(instruction.data),
    dataSha256: hex(await sha256(instruction.data)),
  }))), expectedWrites: exactLockWrites, messageHash: exactLockTransaction.messageHash,
  stepIntentHash: exactLockStepIntentHash, expectedWritesHash: exactLockWritesHash, packet: exactLockTransaction.packet,
  simulation: { status: "succeeded" as const, contextSlot: 5n, unitsConsumed: 1n,
    logsHash: "a".repeat(64), returnDataHash: null, error: null }, warnings: [],
};
const exactLockReview = await createReviewHash(exactLockReviewBase);
const exactLockPrepared = { step: exactLockStep, transaction: exactLockTransaction,
  review: exactLockReviewBase, ...exactLockReview };
const exactLockSignatureBytes = new Uint8Array(await webcrypto.subtle.sign("Ed25519", receiptPayerKeys.privateKey,
  exactLockPrepared.transaction.serializedMessage));
const exactLockSignature = bs58.encode(exactLockSignatureBytes);
const exactLockReceipt = createMimirBetaStageReceipt({ preparedStep: exactLockPrepared,
  signature: exactLockSignature, attempt: 1, retryOfSignature: null });
const exactLockSignedBytes = exactLockTransaction.serializedTransaction.slice();
exactLockSignedBytes.set(exactLockSignatureBytes, exactLockTransaction.serializedMessage.length);
const exactLockMessage = getCompiledTransactionMessageDecoder().decode(exactLockTransaction.serializedMessage);
assert.equal(exactLockMessage.version, 1);
if (exactLockMessage.version !== 1) throw new Error("expected TxV1");
const exactLockPreBalances = exactLockMessage.staticAccounts.map((address) => address === creator ? 10 : address === compositeCollateralLock.address ? 0 : 1);
const exactLockPostBalances = exactLockMessage.staticAccounts.map((address) => address === creator ? 8 : 1);
const exactLockFinalized = decodeMimirBetaFinalizedTransactionResponse(exactLockSignature, {
  slot: Number(compositeFinalizedSlot), blockTime: Number(compositeFinalizedBlockTime), version: 1,
  transaction: [base64(exactLockSignedBytes), "base64"], meta: {
    err: null, fee: 1, preBalances: exactLockPreBalances, postBalances: exactLockPostBalances,
    preTokenBalances: [], postTokenBalances: [], loadedAddresses: { writable: [], readonly: [] }, innerInstructions: null,
  },
});
assert.ok(exactLockFinalized);
const verifyExactLock = (data: Uint8Array) => verifyMimirBetaFinalizedReceiptEvidence({ receipt: exactLockReceipt,
  preparedStep: exactLockPrepared, transaction: exactLockFinalized,
  postAccounts: { slot: compositeFinalizedSlot, addresses: [compositeCollateralLock.address, creator], value: [
    { address: compositeCollateralLock.address, owner: addr(10), executable: false, lamports: 1n, data },
    { address: creator, owner: MIMIR_BETA_SYSTEM_PROGRAM_ID, executable: false, lamports: 8n, data: new Uint8Array() },
  ] } });
assert.equal((await verifyExactLock(collateralLockData(compositeFinalizedSlot, compositeFinalizedBlockTime))).state, "finalized");
await assert.rejects(() => verifyExactLock(collateralLockData(compositeSimulationSlot, compositeFinalizedBlockTime)),
  /collateral-lock runtime fields differ from finalized transaction context/);
await assert.rejects(() => verifyExactLock(collateralLockData(compositeFinalizedSlot, compositeSimulationUnixTs)),
  /collateral-lock runtime fields differ from finalized transaction context/);
const driftedCompositeLock = collateralLockData(compositeFinalizedSlot, compositeFinalizedBlockTime);
driftedCompositeLock[159] ^= 1;
await assert.rejects(() => verifyExactLock(driftedCompositeLock), /account data postcondition hash mismatch/);

const sampledArgs = { programId: addr(1), snapshot: addr(60), feedConfig: addr(61), registry: addr(62), sourcingPlan: addr(63),
  sources: [{ sourceConfig: addr(64), sourceRing: addr(65), sourceIndex: 0, adapterType: 6 as const },
    { sourceConfig: addr(66), sourceRing: addr(67), sourceIndex: 1, adapterType: 4 as const }],
  feedId: new Uint8Array(32).fill(7), maxObservationAgeSlots: 150, previousSnapshotRevision: 0n, nextSnapshotRevision: 1n,
  expectedSourceSetRevision: 1n, expectedPlanHash: new Uint8Array(32).fill(9) };
await assert.rejects(() => buildMimirBetaSampledSnapshotInstruction({ ...sampledArgs, readiness: { status: "warming" } }), code("PLAN_STALE"));
await assert.rejects(() => buildMimirBetaSampledSnapshotInstruction({ ...sampledArgs, readiness: { status: "ready" },
  sources: [{ ...sampledArgs.sources[0]!, adapterType: 7 as never }] }), code("PROGRAM_ABI_MISMATCH"));
const sampledPublish = await buildMimirBetaSampledSnapshotInstruction({ ...sampledArgs, readiness: { status: "ready" } });
const sampledDecoded = decodeRefreshClassicMixedBoundedSnapshotV1Data(sampledPublish.data);
assert.deepEqual(sampledDecoded.proofs, [{ kind: 9 }, { kind: 9 }]);
assert.equal(sampledDecoded.sourceCount, 2);
assert.deepEqual(sampledPublish.data.subarray(1, 92), buildMimirBetaClassicAtomicLiteSnapshotInstruction(sampledArgs).data.subarray(1));
assert.equal(sampledPublish.accounts.length, 4 + 1 + 4 + 6);
assert.equal(sampledPublish.accounts[4]!.address, "Sysvar1nstructions1111111111111111111111111");
assert.deepEqual(sampledPublish.accounts.slice(9).map((account) => account.address).filter((_, index) => index % 3 !== 0),
  ["pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA", "6naEzKeUuFh1Jeeu51NXQgr5qkXgXtc9WKNct4xynVJc",
    "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8", "A7ZG7ByDi8DpzT9Ab7CiXhvgYTJQmaDPJkMDoPitaCQV"]);
assert.ok(sampledPublish.accounts.every((account, index) => account.isWritable === (index === 0) && !account.isSigner));

{
  const { deriveMimirBetaClassicFeedId } = await import("../src/beta/abi.js");
  const v0 = await creationFixture(1, [governanceAuthority], "classic", addr(9));
  const v4242 = await creationFixture(1, [governanceAuthority], "classic", addr(9), { variant: 4242 });
  const expected = await deriveMimirBetaClassicFeedId(addr(6), addr(2), 4242);
  assert.equal(v4242.plan.feedId, expected);
  assert.equal(v4242.plan.variant, 4242);
  assert.equal(v0.plan.variant, undefined);
  assert.ok(!v0.canonicalDraftJson.includes("\"variant\":") && v4242.canonicalDraftJson.includes("\"variant\":\"4242\""));
  assert.notEqual(v0.draftHash, v4242.draftHash);
  const frozen = await creationFixture(1, [governanceAuthority], "classic", addr(9), { variant: 4242, frozenFeedId: expected });
  assert.equal(frozen.draftHash, v4242.draftHash);
  await assert.rejects(creationFixture(1, [governanceAuthority], "classic", addr(9), { variant: 4242, frozenFeedId: v0.plan.feedId }),
    (error: any) => error?.code === "INVALID_ARGUMENT");
  await assert.rejects(creationFixture(1, [governanceAuthority], "classic", addr(9), { variant: "new", receipts: [{} as never] }),
    (error: any) => error?.code === "INVALID_ARGUMENT" && /resolved before resume/.test(error.message));
  const drawn = await creationFixture(1, [governanceAuthority], "classic", addr(9), { variant: "new" });
  assert.ok(drawn.plan.variant! >= 1 && drawn.plan.feedId === await deriveMimirBetaClassicFeedId(addr(6), addr(2), drawn.plan.variant!));
  const { deriveMimirBetaVariantFinalPdas } = await import("../src/beta/pairFeeds.js");
  const v0Final = (await deriveMimirBetaVariantFinalPdas(addr(10), addr(6), addr(2), 0))[0]!;
  const v0Calls = { blockhash: 0, simulation: 0 };
  await assert.rejects(creationFixture(1, [governanceAuthority], "classic", addr(9), { occupiedProposalAddress: v0Final, preparationCalls: v0Calls }),
    (error: any) => error?.code === "VARIANT_TAKEN");
  assert.equal(v0Calls.simulation, 0);
  await assert.rejects(creationFixture(1, [governanceAuthority], "classic", addr(9), { variant: 0, occupiedProposalAddress: v0Final }),
    (error: any) => error?.code === "VARIANT_TAKEN");
  const v4242Final = (await deriveMimirBetaVariantFinalPdas(addr(10), addr(6), addr(2), 4242))[0]!;
  await assert.rejects(creationFixture(1, [governanceAuthority], "classic", addr(9), { variant: 4242, occupiedProposalAddress: v4242Final }),
    (error: any) => error?.code === "VARIANT_TAKEN");
  const drawnPastV0 = await creationFixture(1, [governanceAuthority], "classic", addr(9), { variant: "new", occupiedProposalAddress: v0Final });
  assert.ok(drawnPastV0.plan.variant! >= 1);
  const variantReceipt = await signedStageReceipt(v4242.next!);
  assert.equal(variantReceipt.stepId, "classic:activate");
  const resumeVariant = (observations: readonly never[]) => creationFixture(1, [governanceAuthority], "classic", addr(9), {
    variant: 4242, frozenFeedId: expected, pools: v4242.selectedPools!, receipts: [variantReceipt], observations, preserveDraftPoolEvidence: true });
  const ownPending = await resumeVariant([]);
  assert.equal(ownPending.draftHash, v4242.draftHash, "own pending activation over initialized final PDAs is not VARIANT_TAKEN");
  assert.equal(ownPending.reconciliation.action, "await-finality");
  await assert.rejects(resumeVariant([{ state: "failed", stepId: variantReceipt.stepId, signature: variantReceipt.signature, observedSlot: 5n,
    messageHash: variantReceipt.messageHash, rollback: "baseline-matched" } as never]),
  (error: any) => error?.code === "VARIANT_TAKEN" && error.message.includes("another journey"));
}

const commitmentsOf = (method: string) => [...new Set(rpcEvents.filter((event) => event.method === method).map((event) => event.commitment))].sort();
assert.deepEqual(commitmentsOf("getLatestBlockhash"), ["confirmed"]);
assert.deepEqual(commitmentsOf("simulateTransaction"), ["confirmed"]);
assert.deepEqual(commitmentsOf("getFeeForMessage"), ["confirmed"]);
assert.ok(commitmentsOf("getMultipleAccounts").includes("confirmed"));

// Composite creation classifies each component's tag-65 input from its planned post-refresh publication.
{
  const plannedCalls: Address[] = [];
  const cpmmPdas = await deriveMimirBetaFeedPdas({ programId: addr(10), feedId: existingCpmmFeedId });
  const [cpmmRing] = await deriveMimirBetaPda({ programId: addr(10), seed: "source_ring",
    values: [addressBytes(existingCpmmFeedId), Uint8Array.of(0), Uint8Array.of(1, 0)] });
  const planned = (source: number, lastTag: number, kinds: readonly number[] | null = [0x82]) => async (feedId: Uint8Array, payer?: Address) => {
    plannedCalls.push(bytesAddress(feedId)); if (payer !== undefined) assert.equal(payer, creator, "classic publication is paid by the creation authority");
    const ix = (tag: number, accounts: readonly Address[]) => ({ programAddress: addr(10),
      accounts: accounts.map((address) => ({ address, isSigner: false, isWritable: true })), data: Uint8Array.of(tag) });
    return { instructions: [ix(77, [creator, cpmmRing]), ix(lastTag, [cpmmPdas.snapshot[0]])], snapshotSource: source,
      ...(kinds ? { frontierWireKinds: kinds } : {}) };
  };
  const postRing = atomicRing(compositeSimulationSlot); postRing.set(addressBytes(existingCpmmFeedId), RING_OFFSETS.feedId);
  const postSnapshot = Uint8Array.from(atomicSnapshot(compositeSimulationSlot, 1, existingCpmmFeedId)); postSnapshot[107] = 5;
  const simulationAccountOverrides = new Map([[cpmmRing, postRing], [cpmmPdas.snapshot[0], postSnapshot]].map(([address, data]) =>
    [address as Address, { owner: addr(10), executable: false, lamports: 10n, data: data as Uint8Array }]));
  const hybrid = async (classicPublication: ReturnType<typeof planned> | undefined) => {
    const base = { successfulCompositeActivation: true as const, componentCount: 4 as const, existingSentinelPools: [cpmmPool], simulationAccountOverrides,
      ...(classicPublication ? { classicPublication } : {}) };
    const first = await creationFixture(1, [creator], "composite", addr(9), base);
    const receipt = first.next!.step.stepId === "composite:configure" ? await signedStageReceipt(first.next!) : null;
    const root = !receipt ? first : await creationFixture(1, [creator], "composite", addr(9), { ...base, receipts: [receipt],
      observations: [{ state: "finalized" as const, stepId: receipt.stepId, signature: receipt.signature, observedSlot: compositeFinalizedSlot,
        accountContextSlot: compositeFinalizedSlot, messageHash: receipt.messageHash, evidenceHash: "e".repeat(64),
        writes: receipt.reviewedStep.step.expectedWrites.map((write, index) => ({ index, address: write.address, kind: write.proof.kind,
          evidenceHash: "f".repeat(64) })) }] });
    assert.equal(root.next!.step.stepId, "composite:activate");
    const instructions = root.next!.review.instructions;
    const tags = instructions.map(({ dataBase64 }) => fromBase64(dataBase64)[0]);
    const root65 = instructions.find(({ dataBase64 }) => fromBase64(dataBase64)[0] === 65)!;
    return { root, tags, inputs: root65.accounts.map(({ address }) => address) };
  };
  const bounded = await hybrid(planned(5, 83));
  assert.ok(plannedCalls.includes(existingCpmmFeedId), "the adapter-2 component is planned through classicPublication");
  assert.ok(bounded.inputs.includes(cpmmPdas.snapshot[0]), "A1: tag 65 takes the bounded component's FeedSnapshot");
  assert.ok(!bounded.inputs.includes(cpmmRing), "A1: the bounded component's ring is not a tag-65 input");
  const at83 = bounded.tags.indexOf(83);
  assert.ok(at83 > 0 && bounded.tags[at83 - 1] === 77 && bounded.tags.indexOf(65) > at83, `A1: [77,83] precede tag 65; tags=${bounded.tags}`);
  assert.deepEqual(bounded.root.next!.step.expectedWrites.filter(({ address }) => address === cpmmRing || address === cpmmPdas.snapshot[0])
    .map(({ proof }) => proof.kind === "account" && proof.after.exists && proof.after.data.kind === "sdk-codec" ? proof.after.data.codec : null),
  ["bounded-source-ring-v1", "bounded-feed-snapshot-v5"], "A2: receipt state carries the bounded [77,83] writes");
  const boundedReceipt = await signedStageReceipt(bounded.root.next!);
  assert.equal(boundedReceipt.reviewedStep.step.stepId, "composite:activate", "A2: the hybrid activation review authenticates as a receipt");
  const resumed = await creationFixture(1, [creator], "composite", addr(9), { successfulCompositeActivation: true, componentCount: 4,
    existingSentinelPools: [cpmmPool], simulationAccountOverrides, classicPublication: planned(5, 83), receipts: [boundedReceipt] });
  assert.ok(resumed.plan.steps.some(({ stepId }) => stepId === "composite:activate"), "A2: resume admits the hybrid activation receipt");
  for (const [label, publication] of [["A3 source 1", planned(1, 82)], ["A6 source 6", planned(6, 83)], ["A6 not tag 83", planned(5, 82)],
    ["A7 quiet kind 5", planned(5, 83, [5])], ["A7 prepared kind 2", planned(5, 83, [2])], ["A7 two sources", planned(5, 83, [0x82, 0x82])],
    ["A7 unknown kinds", planned(5, 83, null)]] as const) {
    const ring = await hybrid(publication);
    assert.ok(ring.inputs.includes(cpmmRing) && !ring.inputs.includes(cpmmPdas.snapshot[0]), `${label}: component stays a ring input`);
    assert.ok(!ring.tags.includes(83), `${label}: no classic publication unit is scheduled`);
  }
  const legacy = await hybrid(undefined);
  assert.ok(legacy.inputs.includes(cpmmRing), "A5: without a planner the existing ring vector is unchanged");
  const foreign = async (feedId: Uint8Array) => ({ ...(await planned(5, 83)(feedId)),
    instructions: [(await planned(5, 83)(feedId)).instructions[0]!, { programAddress: addr(10), accounts: [{ address: addr(199), isSigner: false, isWritable: true }], data: Uint8Array.of(83) }] });
  await assert.rejects(() => hybrid(foreign), /PLAN_STALE/, "A6: a [77,83] unit not bound to this feed's snapshot fails closed");
}
console.log("beta creation-stage tests passed");
