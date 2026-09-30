import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { chmod, link, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getAddressFromPublicKey, type Address } from "@solana/kit";
import { Keypair } from "@solana/web3.js";
import {
  MIMIR_BETA_MPL_CORE_PROGRAM_ID,
  MIMIR_BETA_SYSTEM_PROGRAM_ID,
  MIMIR_BETA_TRANSACTION_V1_FEATURE,
  MIMIR_BETA_TRANSACTION_V1_FEATURE_OWNER,
  compileMimirBetaTransactionV1,
  partiallySignMimirBetaTransactionV1,
  verifyMimirBetaWalletSignedTransactionV1,
  type MimirBetaFeedOwnership,
  type MimirBetaFinalizedTransactionEvidence,
  type MimirBetaUnsignedTransaction,
} from "../src/beta/index.js";
import {
  parseAuthority,
  readCoreTransferRuntimeManifest,
  runMimirBetaCoreTransferQa,
  type CoreTransferDependencies,
  type CoreTransferSnapshot,
} from "../scripts/mimir-beta-core-transfer-qa.js";

const generated = (): Address => Keypair.generate().publicKey.toBase58() as Address;
const creatorKeys = await webcrypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"]) as CryptoKeyPair;
const creator = await getAddressFromPublicKey(creatorKeys.publicKey);
const recipient = generated(); const feed = generated(); const asset = generated();
const digest = (value: string): string => createHash("sha256").update(value).digest("hex");
const canonicalJson = (value: unknown): string => {
  const sort = (item: unknown): unknown => Array.isArray(item) ? item.map(sort) : item && typeof item === "object" ?
    Object.fromEntries(Object.keys(item).sort().map((key) => [key, sort((item as Record<string, unknown>)[key])])) : item;
  return `${JSON.stringify(sort(value))}\n`;
};
const sdkSha256 = "bcd394dcd1e517905bb8b807032469334558399c4020d80a34d29950f1757583";
const genesisHash = generated();
const deployment = {
  cluster: "localnet", mimirProgramId: generated(), agentRegistryProgramId: generated(),
  mplCoreProgramId: MIMIR_BETA_MPL_CORE_PROGRAM_ID, systemProgramId: MIMIR_BETA_SYSTEM_PROGRAM_ID,
  tokenProgramId: generated(), lookupTableProgramId: generated(), physicalCollection: generated(),
  collectionPointer: "c1:bafkreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", programDataAddress: generated(),
};
const roles = { creator, creatorCollateralAta: generated(), authority: generated(), payer: generated(), approver: generated(), recipient };
function manifest(): Record<string, unknown> {
  const pool = generated();
  return {
    schema: "mimir-captured-localnet-runtime-v1", version: "1",
    runtime: { runId: "mimir-run-1", rpcUrl: "http://127.0.0.1:18899/", wsUrl: "ws://127.0.0.1:18900/",
      genesisHash, agaveVersion: "4.2.1", bootstrapReceiptSha256: digest("bootstrap"), replayBundleIdentitySha256: digest("replay") },
    deployment,
    txV1Capability: { schema: "mimir-localnet-txv1-capability-v1", version: "1", featureAddress: MIMIR_BETA_TRANSACTION_V1_FEATURE,
      owner: MIMIR_BETA_TRANSACTION_V1_FEATURE_OWNER, dataSha256: digest("feature"), activationSlot: "10",
      validatorVersion: "4.2.1", featureSet: "565236538", genesisHash, commitment: "finalized", contextSlot: "11" },
    fingerprints: { sdk: sdkSha256, shadow: digest("shadow"), program: digest("program"), sbf: digest("sbf"), capture: digest("capture"), cohort: digest("cohort") },
    roles,
    creation: { governance: { approvers: [roles.authority, roles.approver], classicProposalWindowSlots: "1" },
      classicPolicy: { profile: 0, riskTier: 1, priceExponent: -8, maxDispersionBps: 100, maxSourceActivityAgeSlots: 150,
        minCoverageRatioBps: 8000, maxConfidenceBps: 100, maxSnapshotAgeSlots: 150, anchorPolicyHash: digest("anchor"), nativeExceptionHash: digest("native") },
      compositePolicy: { priceExponent: -8, maxSnapshotAgeSlots: 150, maxComponentSnapshotAgeSlots: 150,
        maxComponentConfidenceBps: 100, maxComponentDispersionBps: 100, compositeRefreshFeeLamports: "2" }, solConversionSourceConfig: null },
    capture: { observedSlot: "100", observedUnixTimestamp: "200", evidenceTtlSlots: "200", families: ["orca-whirlpool"],
      selectedPools: [{ selectionSlot: "0", simpleN5SourceIndex: "0", family: "orca-whirlpool", descriptorId: "pool-0",
        descriptorHash: digest("descriptor"), programId: deployment.systemProgramId, pool, baseMint: generated(), quoteMint: generated(),
        baseVault: generated(), quoteVault: generated() }],
      accounts: [{ address: pool, owner: deployment.systemProgramId, lamports: "1", executable: false, dataBase64: "AQ==", dataSha256: digest("account"), roles: ["pool"] }],
      programs: [{ programId: deployment.mimirProgramId, programDataAddress: deployment.programDataAddress, loader: deployment.systemProgramId, elfSha256: digest("elf"), roles: ["mimir"] }] },
    controller: { lookupTables: [], allowedProgramIds: [deployment.mimirProgramId, deployment.systemProgramId], creationContextHash: digest("creation"),
      overlayCohortHash: digest("overlay"), signers: [{ role: "creator", publicKey: roles.creator }, { role: "authority", publicKey: roles.authority }, { role: "approver", publicKey: roles.approver }] },
  };
}
const paths = { runtimeManifest: "/qa/runtime.json", feed, creatorKeypairFile: "/qa/secret-key.json", receipt: "/qa/receipt.json" };
const blockhash = "11111111111111111111111111111111";

function ownership(owner: Address, slot: bigint): MimirBetaFeedOwnership {
  return { cluster: "localnet", feed, feedKind: "classic", immutableCreator: creator, identityAsset: asset, liveCoreOwner: owner,
    displayName: null, observedSlot: slot, verificationStatus: "verified", failureCode: null };
}
const before = (): CoreTransferSnapshot => ({ ownership: ownership(creator, 10n), fingerprints: { feed: "feed-fp", agent: "agent-fp", collection: "collection-fp" } });
const after = (): CoreTransferSnapshot => ({ ownership: ownership(recipient, 13n), fingerprints: { feed: "feed-fp", agent: "agent-fp", collection: "collection-fp" } });

type Fixture = ReturnType<typeof fixture>;
function fixture() {
  const calls = { runtime: 0, inspect: 0, open: 0, compile: 0, sign: 0, send: 0, confirm: 0, finalized: 0, write: 0 };
  let wire = new Uint8Array(); let signedSignature = ""; let receipt = "";
  const dependencies: CoreTransferDependencies = {
    readManifest: async () => manifest(),
    assertReceiptAbsent: async () => {},
    proveRuntime: async () => { calls.runtime += 1; },
    inspect: async (_manifest, _feed, minContextSlot) => { calls.inspect += 1; if (calls.inspect === 1) return before(); assert.equal(minContextSlot, 12n); return after(); },
    openAuthority: async () => { calls.open += 1; return { address: creator, keyPair: creatorKeys }; },
    latestBlockhash: async () => ({ blockhash, lastValidBlockHeight: 99n }),
    quoteFee: async () => 5000n,
    compile: async (args) => { calls.compile += 1; return compileMimirBetaTransactionV1(args); },
    sign: async (args) => { calls.sign += 1; return partiallySignMimirBetaTransactionV1(args); },
    verify: verifyMimirBetaWalletSignedTransactionV1,
    send: async (_manifest, bytes) => {
      calls.send += 1; wire = bytes.slice();
      const verified = await verifyMimirBetaWalletSignedTransactionV1({ transaction: lastTransaction!, walletAddress: creator, walletSignedTransaction: bytes, preservedSignatures: [] });
      signedSignature = verified.firstSignature; return signedSignature;
    },
    confirm: async (_manifest, proof) => { calls.confirm += 1; assert.equal(proof.signature, signedSignature); assert.equal(proof.blockhash, blockhash); assert.equal(proof.lastValidBlockHeight, 99n); },
    getFinalizedTransaction: async () => { calls.finalized += 1; return {}; },
    decode: (signature): MimirBetaFinalizedTransactionEvidence => ({
      signature, slot: 12n, blockTime: 1n, version: 1, transactionBytes: wire.slice(), messageBytes: lastTransaction!.serializedMessage.slice(), signatures: [signature],
      resolvedAccountKeys: [], meta: { err: null, fee: 5000n, preBalances: [], postBalances: [], preTokenBalances: [], postTokenBalances: [], loadedAddresses: { writable: [], readonly: [] }, innerInstructions: [] },
    }),
    writeReceipt: async (_path, contents) => { calls.write += 1; receipt = contents; },
  };
  let lastTransaction: MimirBetaUnsignedTransaction | undefined;
  const originalCompile = dependencies.compile;
  dependencies.compile = async (args) => lastTransaction = await originalCompile(args);
  return { dependencies, calls, get receipt() { return receipt; }, get transaction() { return lastTransaction; } };
}

const happy = fixture();
const result = await runMimirBetaCoreTransferQa({ ...paths, dependencies: happy.dependencies });
assert.deepEqual(happy.calls, { runtime: 1, inspect: 2, open: 1, compile: 1, sign: 1, send: 1, confirm: 1, finalized: 1, write: 1 });
assert.equal(result.signature, JSON.parse(happy.receipt).signature);
assert.deepEqual(result.counters, { planned: 1, signed: 1, submitted: 1, retry: 0 });
assert.equal((result.projection as { outerInstructionCount: number }).outerInstructionCount, 1);
assert.equal((result.projection as { signerCount: number }).signerCount, 1);
assert.equal((result.projection as { program: string }).program, MIMIR_BETA_MPL_CORE_PROGRAM_ID);
assert.equal(happy.transaction!.messageVersion, 1); assert.equal(happy.transaction!.serializedMessage[0], 0x81);
assert.equal(happy.transaction!.requiredSigners.length, 1); assert.equal(happy.transaction!.instructions.length, 1);

const manifestDirectory = await mkdtemp(join(tmpdir(), "mimir-core-transfer-manifest-"));
try {
  const file = join(manifestDirectory, "runtime.json");
  const expectedManifest = manifest();
  await writeFile(file, canonicalJson(expectedManifest), { mode: 0o400 });
  await chmod(file, 0o444);
  assert.deepEqual(await readCoreTransferRuntimeManifest(file), expectedManifest, "canonical owned read-only regular manifest");
  await chmod(file, 0o600); await assert.rejects(() => readCoreTransferRuntimeManifest(file), /metadata/);
  await chmod(file, 0o400); await assert.rejects(() => readCoreTransferRuntimeManifest(file), /metadata/); await chmod(file, 0o444);
  const hardlink = join(manifestDirectory, "hardlink.json"); await link(file, hardlink);
  await assert.rejects(() => readCoreTransferRuntimeManifest(file), /metadata/); await rm(hardlink);
  const symbolic = join(manifestDirectory, "symbolic.json"); await symlink(file, symbolic);
  await assert.rejects(() => readCoreTransferRuntimeManifest(symbolic), /metadata/);
  const invalidUtf8 = join(manifestDirectory, "invalid-utf8.json"); await writeFile(invalidUtf8, Uint8Array.of(0xff, 0x7b), { mode: 0o400 }); await chmod(invalidUtf8, 0o444);
  await assert.rejects(() => readCoreTransferRuntimeManifest(invalidUtf8), /JSON/);
  const noncanonical = join(manifestDirectory, "noncanonical.json"); await writeFile(noncanonical, `${JSON.stringify(manifest())}\n`, { mode: 0o400 }); await chmod(noncanonical, 0o444);
  await assert.rejects(() => readCoreTransferRuntimeManifest(noncanonical), /canonical/);
  const oversized = join(manifestDirectory, "oversized.json"); await writeFile(oversized, new Uint8Array(32 * 1_048_576 + 1), { mode: 0o400 });
  await assert.rejects(() => readCoreTransferRuntimeManifest(oversized), /metadata/);
} finally { await rm(manifestDirectory, { recursive: true, force: true }); }

const preSendCases: Array<[string, (test: Fixture) => void]> = [
  ["old invented schema", (test) => { test.dependencies.readManifest = async () => ({ schema: "mimir-beta-core-transfer-runtime", version: 1, sealed: true, creator, recipient }); }],
  ["unknown field", (test) => { test.dependencies.readManifest = async () => ({ ...manifest(), unexpected: true }); }],
  ["unknown nested field", (test) => { const value = manifest(); test.dependencies.readManifest = async () => ({ ...value, runtime: { ...(value.runtime as object), unexpected: true } }); }],
  ["unknown selected-pool field", (test) => { const value = manifest(); const capture = value.capture as { selectedPools: object[] }; test.dependencies.readManifest = async () => ({ ...value, capture: { ...capture, selectedPools: [{ ...capture.selectedPools[0], unexpected: true }] } }); }],
  ["wrong SDK pin", (test) => { const value = manifest(); test.dependencies.readManifest = async () => ({ ...value, fingerprints: { ...(value.fingerprints as object), sdk: digest("wrong-sdk") } }); }],
  ["genesis mismatch", (test) => { const value = manifest(); test.dependencies.readManifest = async () => ({ ...value, txV1Capability: { ...(value.txV1Capability as object), genesisHash: generated() } }); }],
  ["validator mismatch", (test) => { const value = manifest(); test.dependencies.readManifest = async () => ({ ...value, runtime: { ...(value.runtime as object), agaveVersion: "4.2.2" } }); }],
  ["malformed feature set", (test) => { const value = manifest(); test.dependencies.readManifest = async () => ({ ...value, txV1Capability: { ...(value.txV1Capability as object), featureSet: "0565236538" } }); }],
  ["non-loopback", (test) => { const value = manifest(); test.dependencies.readManifest = async () => ({ ...value, runtime: { ...(value.runtime as object), rpcUrl: "http://example.com:18899/" } }); }],
  ["genesis/feature", (test) => { test.dependencies.proveRuntime = async () => { throw new Error("runtime mismatch"); }; }],
  ["feed", (test) => { test.dependencies.inspect = async () => ({ ...before(), ownership: { ...before().ownership, verificationStatus: "unverified" } }); }],
  ["owner", (test) => { test.dependencies.inspect = async () => ({ ...before(), ownership: ownership(generated(), 10n) }); }],
  ["recipient", (test) => { const value = manifest(); test.dependencies.readManifest = async () => ({ ...value, roles: { ...(value.roles as object), recipient: creator } }); }],
  ["key topology", (test) => { test.dependencies.openAuthority = async () => { throw new Error("authority file metadata rejected"); }; }],
  ["key pubkey", (test) => { test.dependencies.openAuthority = async () => ({ address: generated(), keyPair: creatorKeys }); }],
  ["version", (test) => { const base = test.dependencies.compile; test.dependencies.compile = async (args) => ({ ...await base(args), messageVersion: 0 as 1 }); }],
  ["ALT", (test) => { const base = test.dependencies.compile; test.dependencies.compile = async (args) => { const tx = await base(args); return { ...tx, packet: { ...tx.packet, accountCount: tx.packet.accountCount + 1 } }; }; }],
  ["ix", (test) => { const base = test.dependencies.compile; test.dependencies.compile = async (args) => ({ ...await base(args), instructions: [] }); }],
  ["lifetime", (test) => { const base = test.dependencies.compile; test.dependencies.compile = async (args) => ({ ...await base(args), lastValidBlockHeight: 100n }); }],
];
for (const [label, mutate] of preSendCases) {
  const test = fixture(); mutate(test);
  await assert.rejects(() => runMimirBetaCoreTransferQa({ ...paths, dependencies: test.dependencies }), label);
  assert.equal(test.calls.send, 0, `${label}: send0`);
}

assert.deepEqual(parseAuthority(Uint8Array.from(Buffer.from(JSON.stringify(Array.from({ length: 64 }, (_, index) => index))))), Uint8Array.from({ length: 64 }, (_, index) => index));
for (const invalid of ["[]", JSON.stringify(Array(64).fill(-1)), JSON.stringify(Array(63).fill(1)), JSON.stringify([...Array(63).fill(1), 1.5])]) {
  assert.throws(() => parseAuthority(Uint8Array.from(Buffer.from(invalid))));
}

const postSendCases: Array<[string, (test: Fixture) => void]> = [
  ["ambiguous send", (test) => { test.dependencies.send = async () => { test.calls.send += 1; return "different-signature"; }; }],
  ["finality", (test) => { test.dependencies.confirm = async () => { test.calls.confirm += 1; throw new Error("not finalized"); }; }],
  ["decode", (test) => { test.dependencies.decode = () => null; }],
  ["finalized ALT", (test) => { const decode = test.dependencies.decode; test.dependencies.decode = (signature, value) => { const proof = decode(signature, value)!; return { ...proof, meta: { ...proof.meta, loadedAddresses: { writable: [generated()], readonly: [] } } }; }; }],
  ["post owner", (test) => { test.dependencies.inspect = async (_manifest, _feed, min) => min === undefined ? before() : ({ ...after(), ownership: ownership(creator, 13n) }); }],
  ["post fingerprints", (test) => { test.dependencies.inspect = async (_manifest, _feed, min) => min === undefined ? before() : ({ ...after(), fingerprints: { ...after().fingerprints, agent: "changed" } }); }],
];
for (const [label, mutate] of postSendCases) {
  const test = fixture(); mutate(test);
  await assert.rejects(() => runMimirBetaCoreTransferQa({ ...paths, dependencies: test.dependencies }), label);
  assert.ok(test.calls.send <= 1, `${label}: at most one send`); assert.equal(test.calls.write, 0, `${label}: no receipt`);
}

for (const forbidden of ["secret-key.json", "/qa/secret-key.json", "127.0.0.1:8899", "127.0.0.1:8900", Buffer.from(happy.transaction!.serializedTransaction).toString("base64")]) {
  assert.equal(happy.receipt.includes(forbidden), false, `receipt leaked ${forbidden}`);
}
assert.equal(happy.receipt.endsWith("\n"), true); assert.equal(happy.receipt, `${JSON.stringify(JSON.parse(happy.receipt))}\n`, "receipt keys are canonical");

console.log("Mimir beta Core transfer QA runner tests passed");
