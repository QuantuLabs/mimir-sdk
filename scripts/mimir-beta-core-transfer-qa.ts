import { createHash, webcrypto } from "node:crypto";
import { constants, lstat, open, writeFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";
import { Connection } from "@solana/web3.js";
import { address, getAddressFromPublicKey, getProgramDerivedAddress, type Address } from "@solana/kit";
import { getAddressEncoder } from "@solana/addresses";
import { getCompiledTransactionMessageDecoder } from "@solana/transaction-messages";
import {
  MIMIR_BETA_TRANSACTION_V1_FEATURE,
  MIMIR_BETA_TRANSACTION_V1_FEATURE_OWNER,
  MIMIR_BETA_TRANSACTION_V1_MAX_ACCOUNTS,
  MIMIR_BETA_TRANSACTION_V1_MAX_BYTES,
  MIMIR_BETA_TRANSACTION_V1_MAX_INSTRUCTIONS,
  MIMIR_BETA_TRANSACTION_V1_MAX_SIGNATURES,
  buildMimirBetaCoreTransferV1,
  compileMimirBetaTransactionV1,
  decodeMimirBetaFinalizedTransactionResponse,
  inspectMimirFeedOwnership,
  partiallySignMimirBetaTransactionV1,
  verifyMimirBetaWalletSignedTransactionV1,
  type MimirBetaDeployment,
  type MimirBetaFeedOwnership,
  type MimirBetaFinalizedTransactionEvidence,
  type MimirBetaInstruction,
  type MimirBetaUnsignedTransaction,
} from "../src/beta/index.js";

type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };
type Fingerprints = Readonly<{ feed: string; agent: string; collection: string }>;
export type CoreTransferSnapshot = Readonly<{ ownership: MimirBetaFeedOwnership; fingerprints: Fingerprints }>;

export interface CoreTransferRuntimeManifest {
  readonly schema: "mimir-captured-localnet-runtime-v1";
  readonly version: "1";
  readonly runtime: Readonly<{ rpcUrl: string; wsUrl: string; genesisHash: string; agaveVersion: string }>;
  readonly txV1Capability: Readonly<{ featureSet: string; dataSha256: string; activationSlot: string; contextSlot: string }>;
  readonly deployment: MimirBetaDeployment;
  readonly roles: Readonly<{ creator: Address; recipient: Address }>;
}

export interface CoreTransferDependencies {
  readManifest(path: string): Promise<unknown>;
  assertReceiptAbsent(path: string): Promise<void>;
  proveRuntime(manifest: CoreTransferRuntimeManifest): Promise<void>;
  inspect(manifest: CoreTransferRuntimeManifest, feed: Address, minContextSlot?: bigint): Promise<CoreTransferSnapshot>;
  openAuthority(path: string): Promise<Readonly<{ address: Address; keyPair: CryptoKeyPair }>>;
  latestBlockhash(manifest: CoreTransferRuntimeManifest): Promise<{ blockhash: string; lastValidBlockHeight: bigint }>;
  quoteFee(manifest: CoreTransferRuntimeManifest, message: Uint8Array): Promise<bigint>;
  compile(args: Parameters<typeof compileMimirBetaTransactionV1>[0]): ReturnType<typeof compileMimirBetaTransactionV1>;
  sign(args: Parameters<typeof partiallySignMimirBetaTransactionV1>[0]): ReturnType<typeof partiallySignMimirBetaTransactionV1>;
  verify(args: Parameters<typeof verifyMimirBetaWalletSignedTransactionV1>[0]): ReturnType<typeof verifyMimirBetaWalletSignedTransactionV1>;
  send(manifest: CoreTransferRuntimeManifest, wire: Uint8Array): Promise<string>;
  confirm(manifest: CoreTransferRuntimeManifest, proof: { signature: string; blockhash: string; lastValidBlockHeight: bigint }): Promise<void>;
  getFinalizedTransaction(manifest: CoreTransferRuntimeManifest, signature: string): Promise<unknown>;
  decode(signature: string, value: unknown): MimirBetaFinalizedTransactionEvidence | null;
  writeReceipt(path: string, canonicalJson: string): Promise<void>;
}

const fail = (message: string): never => { throw new Error(message); };
const sha256 = (bytes: Uint8Array | string): string => createHash("sha256").update(bytes).digest("hex");
const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((value, index) => value === b[index]);
const utf8 = (value: string): Uint8Array => new TextEncoder().encode(value);

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value)) || Reflect.ownKeys(value).some((key) => {
      const descriptor = Object.getOwnPropertyDescriptor(value, key); return typeof key !== "string" || !descriptor || !("value" in descriptor);
    })) fail(`${label} is not an ordinary data object`);
  return value as Record<string, unknown>;
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[], label: string): void {
  const actual = Object.keys(value).sort(); const expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) fail(`${label} fields differ`);
}

function localEndpoint(value: unknown, protocols: readonly string[], label: string): string {
  if (typeof value !== "string") fail(`${label} is missing`);
  const endpoint = value as string;
  let parsed: URL;
  try { parsed = new URL(endpoint); } catch { return fail(`${label} is invalid`); }
  if (!protocols.includes(parsed.protocol) || !["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname) || parsed.username || parsed.password) {
    fail(`${label} must be an uncredentialed loopback endpoint`);
  }
  return endpoint;
}

const HASH = /^[0-9a-f]{64}$/;
const DECIMAL = /^(?:0|[1-9][0-9]*)$/;
const SDK_SHA256 = "bcd394dcd1e517905bb8b807032469334558399c4020d80a34d29950f1757583";
const ROOT_KEYS = ["capture", "controller", "creation", "deployment", "fingerprints", "roles", "runtime", "schema", "txV1Capability", "version"] as const;
const DEPLOYMENT_KEYS = ["cluster", "mimirProgramId", "agentRegistryProgramId", "mplCoreProgramId", "systemProgramId", "tokenProgramId", "lookupTableProgramId", "physicalCollection", "collectionPointer", "programDataAddress"] as const;

function text(value: unknown, label: string): string {
  if (typeof value !== "string" || !value || value !== value.trim()) fail(`${label} is invalid`);
  return value as string;
}

function hash(value: unknown, label: string): string {
  const result = text(value, label); if (!HASH.test(result)) fail(`${label} is invalid`); return result;
}

function decimal(value: unknown, label: string): string {
  const result = text(value, label); if (!DECIMAL.test(result) || BigInt(result) > (1n << 64n) - 1n) fail(`${label} is invalid`); return result;
}

function jsonValue(value: unknown, label: string): void {
  if (value === null || typeof value === "boolean" || typeof value === "string") return;
  if (typeof value === "number" && Number.isSafeInteger(value)) return;
  if (Array.isArray(value)) { value.forEach((item) => jsonValue(item, label)); return; }
  const object = record(value, label); Object.values(object).forEach((item) => jsonValue(item, label));
}

function manifestAddress(value: unknown, label: string): Address {
  if (typeof value !== "string") fail(`${label} is missing`);
  try { return address(value as string); } catch { return fail(`${label} is invalid`); }
}

function parseRuntimeManifest(value: unknown): CoreTransferRuntimeManifest {
  const root = record(value, "runtime manifest");
  exactKeys(root, ROOT_KEYS, "runtime manifest");
  if (root.schema !== "mimir-captured-localnet-runtime-v1" || root.version !== "1") fail("runtime manifest version differs");
  const runtime = record(root.runtime, "runtime");
  exactKeys(runtime, ["runId", "rpcUrl", "wsUrl", "genesisHash", "agaveVersion", "bootstrapReceiptSha256", "replayBundleIdentitySha256"], "runtime");
  text(runtime.runId, "runtime run ID"); text(runtime.genesisHash, "runtime genesis hash"); text(runtime.agaveVersion, "runtime Agave version");
  hash(runtime.bootstrapReceiptSha256, "bootstrap receipt fingerprint"); hash(runtime.replayBundleIdentitySha256, "replay bundle fingerprint");
  const deployment = record(root.deployment, "deployment");
  exactKeys(deployment, DEPLOYMENT_KEYS, "deployment");
  if (deployment.cluster !== "localnet") fail("deployment is not localnet");
  for (const key of DEPLOYMENT_KEYS) if (key !== "cluster" && key !== "collectionPointer") manifestAddress(deployment[key], `deployment.${key}`);
  text(deployment.collectionPointer, "deployment collection pointer");
  const parsedDeployment = {
    cluster: "localnet",
    mimirProgramId: manifestAddress(deployment.mimirProgramId, "Mimir program"),
    agentRegistryProgramId: manifestAddress(deployment.agentRegistryProgramId, "Agent program"),
    mplCoreProgramId: manifestAddress(deployment.mplCoreProgramId, "Core program"),
    systemProgramId: manifestAddress(deployment.systemProgramId, "System program"),
    physicalCollection: manifestAddress(deployment.physicalCollection, "collection"),
    collectionPointer: deployment.collectionPointer as string,
  } as const;
  const roles = record(root.roles, "roles");
  exactKeys(roles, ["creator", "creatorCollateralAta", "authority", "payer", "approver", "recipient"], "roles");
  Object.entries(roles).forEach(([key, role]) => manifestAddress(role, `roles.${key}`));
  const creator = manifestAddress(roles.creator, "creator"); const recipient = manifestAddress(roles.recipient, "recipient");
  if (creator === recipient) fail("recipient must differ from creator");
  const capability = record(root.txV1Capability, "TxV1 capability");
  exactKeys(capability, ["schema", "version", "featureAddress", "owner", "dataSha256", "activationSlot", "validatorVersion", "featureSet", "genesisHash", "commitment", "contextSlot"], "TxV1 capability");
  const activationSlot = decimal(capability.activationSlot, "TxV1 activation slot");
  const contextSlot = decimal(capability.contextSlot, "TxV1 context slot");
  const featureSet = decimal(capability.featureSet, "TxV1 feature set");
  const dataSha256 = hash(capability.dataSha256, "TxV1 data fingerprint");
  if (capability.schema !== "mimir-localnet-txv1-capability-v1" || capability.version !== "1" || capability.featureAddress !== MIMIR_BETA_TRANSACTION_V1_FEATURE ||
    capability.owner !== MIMIR_BETA_TRANSACTION_V1_FEATURE_OWNER || capability.commitment !== "finalized" || capability.genesisHash !== runtime.genesisHash ||
    capability.validatorVersion !== runtime.agaveVersion || BigInt(activationSlot) > BigInt(contextSlot)) fail("TxV1 capability differs");
  const fingerprints = record(root.fingerprints, "fingerprints");
  exactKeys(fingerprints, ["sdk", "shadow", "program", "sbf", "capture", "cohort"], "fingerprints");
  Object.entries(fingerprints).forEach(([key, fingerprint]) => hash(fingerprint, `fingerprints.${key}`));
  if (fingerprints.sdk !== SDK_SHA256) fail("SDK fingerprint differs");
  const creation = record(root.creation, "creation");
  exactKeys(creation, ["governance", "classicPolicy", "compositePolicy", "solConversionSourceConfig"], "creation");
  const governance = record(creation.governance, "creation.governance");
  exactKeys(governance, ["approvers", "classicProposalWindowSlots"], "creation.governance");
  const approvers = governance.approvers; if (!Array.isArray(approvers)) return fail("creation approvers differ");
  approvers.forEach((entry) => manifestAddress(entry, "creation approver")); decimal(governance.classicProposalWindowSlots, "classic proposal window");
  const classic = record(creation.classicPolicy, "creation.classicPolicy");
  exactKeys(classic, ["profile", "riskTier", "priceExponent", "maxDispersionBps", "maxSourceActivityAgeSlots", "minCoverageRatioBps", "maxConfidenceBps", "maxSnapshotAgeSlots", "anchorPolicyHash", "nativeExceptionHash"], "creation.classicPolicy");
  const composite = record(creation.compositePolicy, "creation.compositePolicy");
  exactKeys(composite, ["priceExponent", "maxSnapshotAgeSlots", "maxComponentSnapshotAgeSlots", "maxComponentConfidenceBps", "maxComponentDispersionBps", "compositeRefreshFeeLamports"], "creation.compositePolicy");
  Object.entries(classic).forEach(([key, item]) => key.endsWith("Hash") ? hash(item, `classic.${key}`) : jsonValue(item, `classic.${key}`));
  Object.entries(composite).forEach(([key, item]) => key === "compositeRefreshFeeLamports" ? decimal(item, `composite.${key}`) : jsonValue(item, `composite.${key}`));
  if (creation.solConversionSourceConfig !== null) manifestAddress(creation.solConversionSourceConfig, "SOL conversion source config");
  const capture = record(root.capture, "capture");
  exactKeys(capture, ["observedSlot", "observedUnixTimestamp", "evidenceTtlSlots", "families", "selectedPools", "accounts", "programs"], "capture");
  decimal(capture.observedSlot, "capture observed slot"); decimal(capture.observedUnixTimestamp, "capture timestamp"); decimal(capture.evidenceTtlSlots, "capture evidence TTL");
  const families = capture.families; const selectedPools = capture.selectedPools; const accounts = capture.accounts; const programs = capture.programs;
  if (!Array.isArray(families) || !families.every((entry) => typeof entry === "string") || !Array.isArray(selectedPools) || !Array.isArray(accounts) || !Array.isArray(programs)) return fail("capture collections differ");
  selectedPools.forEach((entry, index) => {
    const pool = record(entry, `selected pool ${index}`);
    exactKeys(pool, ["selectionSlot", "simpleN5SourceIndex", "family", "descriptorId", "descriptorHash", "programId", "pool", "baseMint", "quoteMint", "baseVault", "quoteVault"], `selected pool ${index}`);
    decimal(pool.selectionSlot, "pool selection slot"); if (pool.simpleN5SourceIndex !== null) decimal(pool.simpleN5SourceIndex, "pool source index");
    text(pool.family, "pool family"); text(pool.descriptorId, "pool descriptor"); hash(pool.descriptorHash, "pool descriptor hash");
    for (const key of ["programId", "pool", "baseMint", "quoteMint", "baseVault", "quoteVault"] as const) manifestAddress(pool[key], `pool.${key}`);
  });
  accounts.forEach((entry, index) => {
    const account = record(entry, `capture account ${index}`); exactKeys(account, ["address", "owner", "lamports", "executable", "dataBase64", "dataSha256", "roles"], `capture account ${index}`);
    manifestAddress(account.address, "capture account address"); manifestAddress(account.owner, "capture account owner"); decimal(account.lamports, "capture lamports");
    if (typeof account.executable !== "boolean" || typeof account.dataBase64 !== "string" || !Array.isArray(account.roles) || !account.roles.every((item) => typeof item === "string")) fail("capture account metadata differs"); hash(account.dataSha256, "capture account hash");
  });
  programs.forEach((entry, index) => {
    const program = record(entry, `capture program ${index}`); exactKeys(program, ["programId", "programDataAddress", "loader", "elfSha256", "roles"], `capture program ${index}`);
    manifestAddress(program.programId, "capture program"); manifestAddress(program.programDataAddress, "capture program data"); manifestAddress(program.loader, "capture loader"); hash(program.elfSha256, "capture program hash");
    if (!Array.isArray(program.roles) || !program.roles.every((item) => typeof item === "string")) fail("capture program roles differ");
  });
  const controller = record(root.controller, "controller");
  exactKeys(controller, ["lookupTables", "allowedProgramIds", "creationContextHash", "overlayCohortHash", "signers"], "controller");
  const lookupTables = controller.lookupTables; const allowedProgramIds = controller.allowedProgramIds; const signers = controller.signers;
  if (!Array.isArray(lookupTables) || lookupTables.length !== 0 || !Array.isArray(allowedProgramIds) || !Array.isArray(signers)) return fail("controller topology differs");
  allowedProgramIds.forEach((item) => manifestAddress(item, "controller program")); hash(controller.creationContextHash, "creation context hash"); hash(controller.overlayCohortHash, "overlay cohort hash");
  signers.forEach((entry, index) => { const signer = record(entry, `controller signer ${index}`); exactKeys(signer, ["role", "publicKey"], `controller signer ${index}`); text(signer.role, "controller signer role"); manifestAddress(signer.publicKey, "controller signer public key"); });
  return Object.freeze({
    schema: "mimir-captured-localnet-runtime-v1", version: "1",
    runtime: Object.freeze({ rpcUrl: localEndpoint(runtime.rpcUrl, ["http:"], "RPC endpoint"), wsUrl: localEndpoint(runtime.wsUrl, ["ws:"], "WebSocket endpoint"), genesisHash: runtime.genesisHash as string, agaveVersion: runtime.agaveVersion as string }),
    txV1Capability: Object.freeze({ featureSet, dataSha256, activationSlot, contextSlot }),
    deployment: parsedDeployment, roles: Object.freeze({ creator, recipient }),
  });
}

export function parseAuthority(bytes: Uint8Array): Uint8Array {
  if (!(bytes instanceof Uint8Array) || bytes.length > 512) fail("authority file is too large");
  let value: unknown;
  try { value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { return fail("authority JSON is invalid"); }
  if (!Array.isArray(value) || value.length !== 64 || value.some((entry) => typeof entry !== "number" || !Number.isInteger(entry) || entry < 0 || entry > 255)) {
    fail("authority must contain exactly 64 byte integers");
  }
  return Uint8Array.from(value as number[]);
}

export function reviewCoreTransfer(args: Readonly<{
  manifest: CoreTransferRuntimeManifest;
  asset: Address;
  instruction: MimirBetaInstruction;
  transaction: MimirBetaUnsignedTransaction;
  blockhash: string;
  lastValidBlockHeight: bigint;
}>): Readonly<{ program: Address; outerInstructionCount: 1; signerCount: 1; accountCount: number }> {
  const { manifest, instruction, transaction } = args;
  const compiled = getCompiledTransactionMessageDecoder().decode(transaction.serializedMessage);
  const signerAccounts = instruction.accounts.filter((account) => account.isSigner);
  const topology = [
    [args.asset, false, true], [manifest.deployment.physicalCollection, false, false],
    [manifest.roles.creator, true, true], [manifest.roles.creator, true, false], [manifest.roles.recipient, false, false],
    [manifest.deployment.systemProgramId, false, false], [manifest.deployment.mplCoreProgramId, false, false],
  ] as const;
  if (instruction.programAddress !== manifest.deployment.mplCoreProgramId || instruction.data[0] !== 14 ||
    instruction.accounts.length !== topology.length || instruction.accounts.some((account, index) =>
      account.address !== topology[index]![0] || account.isSigner !== topology[index]![1] || account.isWritable !== topology[index]![2]) ||
    transaction.messageVersion !== 1 || transaction.serializedMessage[0] !== 0x81 || transaction.serializedTransaction[0] !== 0x81 ||
    transaction.feePayer !== manifest.roles.creator || transaction.recentBlockhash !== args.blockhash ||
    transaction.lastValidBlockHeight !== args.lastValidBlockHeight || transaction.instructions.length !== 1 ||
    transaction.instructions[0] !== instruction || transaction.requiredSigners.length !== 1 ||
    transaction.requiredSigners[0] !== manifest.roles.creator || signerAccounts.length !== 2 ||
    signerAccounts.some((account) => account.address !== manifest.roles.creator) || compiled.version !== 1 ||
    compiled.header.numSignerAccounts !== 1 || compiled.numInstructions !== 1 ||
    ((compiled as unknown as { addressTableLookups?: readonly unknown[] }).addressTableLookups?.length ?? 0) !== 0 ||
    transaction.packet.accountCount !== compiled.staticAccounts.length || transaction.packet.instructionCount !== 1 ||
    transaction.packet.signatureCount !== 1 || transaction.packet.serializedMessageBytes !== transaction.serializedMessage.length ||
    transaction.packet.serializedTransactionBytes !== transaction.serializedTransaction.length || !transaction.packet.fitsPacketLimit ||
    transaction.packet.packetLimitBytes !== MIMIR_BETA_TRANSACTION_V1_MAX_BYTES || transaction.config.computeUnitLimit !== 1_400_000 ||
    transaction.config.loadedAccountsDataSizeLimit !== 67_108_864 || transaction.packet.config.computeUnitLimit !== 1_400_000 ||
    transaction.packet.config.loadedAccountsDataSizeLimit !== 67_108_864 ||
    transaction.packet.accountCount > MIMIR_BETA_TRANSACTION_V1_MAX_ACCOUNTS || transaction.packet.instructionCount > MIMIR_BETA_TRANSACTION_V1_MAX_INSTRUCTIONS ||
    transaction.packet.signatureCount > MIMIR_BETA_TRANSACTION_V1_MAX_SIGNATURES || transaction.packet.serializedTransactionBytes > MIMIR_BETA_TRANSACTION_V1_MAX_BYTES) {
    fail("Core transfer review mismatch");
  }
  return { program: instruction.programAddress, outerInstructionCount: 1, signerCount: 1, accountCount: compiled.staticAccounts.length };
}

function canonical(value: unknown): string {
  const normalize = (item: unknown): Json => {
    if (item === null || typeof item === "boolean" || typeof item === "string") return item;
    if (typeof item === "number") { if (!Number.isFinite(item)) fail("non-finite receipt number"); return item; }
    if (typeof item === "bigint") return item.toString();
    if (Array.isArray(item)) return item.map(normalize);
    const source = record(item, "receipt value");
    return Object.fromEntries(Object.keys(source).sort().map((key) => [key, normalize(source[key])]));
  };
  return `${JSON.stringify(normalize(value))}\n`;
}

function assertBefore(manifest: CoreTransferRuntimeManifest, feed: Address, before: CoreTransferSnapshot): asserts before is CoreTransferSnapshot {
  const own = before.ownership;
  if (own.cluster !== "localnet" || own.feed !== feed || own.verificationStatus !== "verified" || own.failureCode !== null ||
    own.identityAsset === null || own.immutableCreator !== manifest.roles.creator || own.liveCoreOwner !== manifest.roles.creator ||
    !before.fingerprints.feed || !before.fingerprints.agent || !before.fingerprints.collection) fail("pre-state ownership proof mismatch");
}

function assertAfter(manifest: CoreTransferRuntimeManifest, feed: Address, before: CoreTransferSnapshot, after: CoreTransferSnapshot, minSlot: bigint): void {
  const own = after.ownership;
  if (own.observedSlot < minSlot || own.cluster !== "localnet" || own.feed !== feed || own.verificationStatus !== "verified" ||
    own.failureCode !== null || own.identityAsset !== before.ownership.identityAsset || own.immutableCreator !== manifest.roles.creator ||
    own.liveCoreOwner !== manifest.roles.recipient || after.fingerprints.feed !== before.fingerprints.feed ||
    after.fingerprints.agent !== before.fingerprints.agent || after.fingerprints.collection !== before.fingerprints.collection) fail("post-state ownership proof mismatch");
}

export async function runMimirBetaCoreTransferQa(args: Readonly<{
  runtimeManifest: string;
  feed: string;
  creatorKeypairFile: string;
  receipt: string;
  dependencies?: CoreTransferDependencies;
}>): Promise<Readonly<Record<string, unknown>>> {
  const dependencies = args.dependencies ?? defaultDependencies;
  if (!isAbsolute(args.runtimeManifest) || !isAbsolute(args.creatorKeypairFile) || !isAbsolute(args.receipt)) fail("all file paths must be absolute");
  const feed = manifestAddress(args.feed, "feed");
  const manifest = parseRuntimeManifest(await dependencies.readManifest(args.runtimeManifest));
  await dependencies.assertReceiptAbsent(args.receipt);
  await dependencies.proveRuntime(manifest);
  const before = await dependencies.inspect(manifest, feed);
  assertBefore(manifest, feed, before);
  const asset = before.ownership.identityAsset!;
  const instruction = buildMimirBetaCoreTransferV1({ deployment: manifest.deployment, asset, authority: manifest.roles.creator, payer: manifest.roles.creator, newOwner: manifest.roles.recipient });
  const authority = await dependencies.openAuthority(args.creatorKeypairFile);
  if (authority.address !== manifest.roles.creator) fail("authority public key differs from creator");
  const lifetime = await dependencies.latestBlockhash(manifest);
  const transaction = await dependencies.compile({ feePayer: manifest.roles.creator, recentBlockhash: lifetime.blockhash, lastValidBlockHeight: lifetime.lastValidBlockHeight, instructions: [instruction] });
  const projection = reviewCoreTransfer({ manifest, asset, instruction, transaction, ...lifetime });
  const fee = await dependencies.quoteFee(manifest, transaction.serializedMessage);
  const signed = await dependencies.sign({ transaction, signerAddress: manifest.roles.creator, keyPair: authority.keyPair });
  const verified = await dependencies.verify({ transaction, walletAddress: manifest.roles.creator, walletSignedTransaction: signed.serializedTransaction, preservedSignatures: [] });
  if (verified.signatures.length !== 1 || !sameBytes(verified.signatures[0]!.signature, signed.signature.signature) ||
    !sameBytes(verified.serializedTransaction, signed.serializedTransaction) ||
    sha256(transaction.serializedMessage) !== transaction.messageHash) fail("signed transaction evidence mismatch");
  const signature = await dependencies.send(manifest, verified.serializedTransaction);
  if (signature !== verified.firstSignature) fail("ambiguous send signature");
  await dependencies.confirm(manifest, { signature, ...lifetime });
  const decoded = dependencies.decode(signature, await dependencies.getFinalizedTransaction(manifest, signature));
  if (!decoded) fail("finalized transaction evidence missing");
  const finalized = decoded as MimirBetaFinalizedTransactionEvidence;
  if (finalized.signature !== signature || finalized.version !== 1 || finalized.meta.err !== null || finalized.signatures.length !== 1 ||
    finalized.signatures[0] !== signature || finalized.meta.loadedAddresses.writable.length !== 0 || finalized.meta.loadedAddresses.readonly.length !== 0 ||
    finalized.slot < before.ownership.observedSlot || finalized.meta.fee !== fee || !sameBytes(finalized.transactionBytes, verified.serializedTransaction) ||
    !sameBytes(finalized.messageBytes, transaction.serializedMessage)) fail("finalized transaction evidence mismatch");
  const after = await dependencies.inspect(manifest, feed, finalized.slot); assertAfter(manifest, feed, before, after, finalized.slot);
  const receipt = {
    schema: "mimir-beta-core-transfer-qa-receipt", version: 1, cluster: "localnet", feed, asset, creator: manifest.roles.creator,
    recipient: manifest.roles.recipient, signature, slots: { before: before.ownership.observedSlot, transaction: finalized.slot, after: after.ownership.observedSlot },
    message: { sha256: transaction.messageHash, bytes: transaction.serializedMessage.length, prefix: "0x81" },
    wire: { sha256: sha256(verified.serializedTransaction), bytes: verified.serializedTransaction.length }, fee,
    projection, ownership: { before: manifest.roles.creator, after: manifest.roles.recipient },
    fingerprints: { before: before.fingerprints, after: after.fingerprints },
    counters: { planned: 1, signed: 1, submitted: 1, retry: 0 },
  } as const;
  await dependencies.writeReceipt(args.receipt, canonical(receipt));
  return receipt;
}

let rpcId = 0;
async function rpcCall(url: string, method: string, params: readonly unknown[]): Promise<unknown> {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }) });
  if (!response.ok) fail(`RPC ${method} HTTP failure`);
  const envelope = record(await response.json(), `RPC ${method}`);
  if (envelope.error !== undefined) fail(`RPC ${method} failed`);
  return envelope.result;
}

function fingerprint(value: unknown): string {
  const account = record(value, "fingerprinted account");
  return sha256(canonical({ owner: account.owner, executable: account.executable, lamports: account.lamports, data: account.data }));
}

async function inspectDefault(manifest: CoreTransferRuntimeManifest, feed: Address, minContextSlot?: bigint): Promise<CoreTransferSnapshot> {
  let coherent: { addresses: readonly Address[]; values: readonly unknown[] } | undefined;
  const rpc = {
    getAccountInfo(requested: Address, config: object) { return { send: () => rpcCall(manifest.runtime.rpcUrl, "getAccountInfo", [requested, config]) }; },
    getMultipleAccounts(requested: readonly Address[], config: object) { return { send: async () => {
      const result = await rpcCall(manifest.runtime.rpcUrl, "getMultipleAccounts", [requested, config]);
      const values = record(result, "getMultipleAccounts result").value;
      if (!Array.isArray(values)) fail("getMultipleAccounts values missing"); coherent = { addresses: requested, values: values as unknown[] }; return result;
    } }; },
  };
  const ownership = await inspectMimirFeedOwnership({ deployment: manifest.deployment, rpc, feed, minContextSlot });
  if (!coherent || ownership.identityAsset === null) fail("ownership coherent snapshot missing");
  const [agent] = await getProgramDerivedAddress({ programAddress: manifest.deployment.agentRegistryProgramId, seeds: [utf8("agent"), getAddressEncoder().encode(ownership.identityAsset!)] });
  const proof = coherent as { addresses: readonly Address[]; values: readonly unknown[] };
  const at = (wanted: Address): unknown => { const index = proof.addresses.indexOf(wanted); if (index < 0 || proof.values[index] == null) fail("fingerprint account missing"); return proof.values[index]; };
  return { ownership, fingerprints: { feed: fingerprint(at(feed)), agent: fingerprint(at(agent)), collection: fingerprint(at(manifest.deployment.physicalCollection)) } };
}

async function openAuthorityDefault(path: string): Promise<Readonly<{ address: Address; keyPair: CryptoKeyPair }>> {
  if (!isAbsolute(path)) fail("authority path must be absolute");
  const before = await lstat(path, { bigint: true }).catch(() => fail("authority file unavailable"));
  if (!before.isFile() || before.isSymbolicLink() || (before.mode & 0o7777n) !== 0o600n || before.nlink !== 1n || before.uid !== BigInt(process.getuid?.() ?? -1) || before.size > 512n) fail("authority file metadata rejected");
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  let fileBytes: Uint8Array | undefined; let secret: Uint8Array | undefined; let seed: Uint8Array | undefined; let pkcs8: Uint8Array | undefined; let publicBytes: Uint8Array | undefined;
  try {
    const after = await handle.stat({ bigint: true });
    if (after.dev !== before.dev || after.ino !== before.ino || after.mode !== before.mode || after.uid !== before.uid || after.nlink !== before.nlink || after.size !== before.size) fail("authority inode changed while opening");
    fileBytes = await handle.readFile(); secret = parseAuthority(fileBytes); seed = secret.slice(0, 32); publicBytes = secret.slice(32);
    pkcs8 = new Uint8Array(48); pkcs8.set(Uint8Array.from([48,46,2,1,0,48,5,6,3,43,101,112,4,34,4,32])); pkcs8.set(seed, 16);
    const privateKey = await webcrypto.subtle.importKey("pkcs8", pkcs8, { name: "Ed25519" }, false, ["sign"]);
    const publicKey = await webcrypto.subtle.importKey("raw", publicBytes, { name: "Ed25519" }, true, ["verify"]);
    const keyPair = { privateKey, publicKey }; return { address: await getAddressFromPublicKey(publicKey), keyPair };
  } finally {
    await handle.close(); fileBytes?.fill(0); secret?.fill(0); seed?.fill(0); pkcs8?.fill(0); publicBytes?.fill(0);
  }
}

export async function readCoreTransferRuntimeManifest(path: string): Promise<unknown> {
  const before = await lstat(path, { bigint: true }).catch(() => fail("runtime manifest unavailable"));
  if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1n || before.uid !== BigInt(process.getuid?.() ?? -1) ||
    (before.mode & 0o7777n) !== 0o444n || before.size < 2n || before.size > 32n * 1_048_576n) fail("runtime manifest metadata rejected");
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const opened = await handle.stat({ bigint: true });
    if (opened.dev !== before.dev || opened.ino !== before.ino || opened.mode !== before.mode || opened.uid !== before.uid || opened.nlink !== before.nlink || opened.size !== before.size) fail("runtime manifest inode changed while opening");
    const bytes = await handle.readFile();
    const finished = await handle.stat({ bigint: true }); const current = await lstat(path, { bigint: true });
    if (finished.dev !== opened.dev || finished.ino !== opened.ino || finished.mode !== opened.mode || finished.uid !== opened.uid || finished.nlink !== opened.nlink || finished.size !== opened.size ||
      current.dev !== opened.dev || current.ino !== opened.ino || current.mode !== opened.mode || current.uid !== opened.uid || current.nlink !== opened.nlink || current.size !== opened.size) fail("runtime manifest changed while reading");
    let manifestJson: string; let manifest: unknown;
    try { manifestJson = new TextDecoder("utf-8", { fatal: true }).decode(bytes); manifest = JSON.parse(manifestJson); } catch { return fail("runtime manifest JSON is invalid"); }
    if (canonical(manifest) !== manifestJson) fail("runtime manifest is not canonical JSON plus one LF");
    return manifest;
  } finally { await handle.close(); }
}

const defaultDependencies: CoreTransferDependencies = {
  readManifest: readCoreTransferRuntimeManifest,
  assertReceiptAbsent: async (path) => { try { await lstat(path); fail("receipt already exists"); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; } },
  proveRuntime: async (manifest) => {
    const [genesis, version, feature] = await Promise.all([
      rpcCall(manifest.runtime.rpcUrl, "getGenesisHash", []), rpcCall(manifest.runtime.rpcUrl, "getVersion", []),
      rpcCall(manifest.runtime.rpcUrl, "getAccountInfo", [MIMIR_BETA_TRANSACTION_V1_FEATURE, { commitment: "finalized", encoding: "base64" }]),
    ]);
    const versionRecord = record(version, "Agave version"); const featureResponse = record(feature, "TxV1 feature response");
    const featureValue = featureResponse.value; const featureContext = record(featureResponse.context, "TxV1 feature context");
    const featureAccount = record(featureValue, "TxV1 feature account"); const data = featureAccount.data;
    const featureBytes = Array.isArray(data) && data[1] === "base64" && typeof data[0] === "string" ? Buffer.from(data[0], "base64") : fail("TxV1 feature data missing");
    const liveFeatureSet = versionRecord["feature-set"];
    if (genesis !== manifest.runtime.genesisHash || versionRecord["solana-core"] !== manifest.runtime.agaveVersion ||
      typeof liveFeatureSet !== "number" || !Number.isSafeInteger(liveFeatureSet) || liveFeatureSet < 0 || BigInt(liveFeatureSet) !== BigInt(manifest.txV1Capability.featureSet) ||
      featureAccount.owner !== MIMIR_BETA_TRANSACTION_V1_FEATURE_OWNER || featureAccount.executable !== false || featureBytes.length !== 9 || featureBytes[0] !== 1 ||
      (typeof featureContext.slot !== "number" && typeof featureContext.slot !== "bigint") || BigInt(featureContext.slot as number) < new DataView(featureBytes.buffer, featureBytes.byteOffset + 1, 8).getBigUint64(0, true)) fail("localnet/Agave/TxV1 runtime proof mismatch");
    const activationSlot = new DataView(featureBytes.buffer, featureBytes.byteOffset + 1, 8).getBigUint64(0, true);
    if (sha256(featureBytes) !== manifest.txV1Capability.dataSha256 || activationSlot !== BigInt(manifest.txV1Capability.activationSlot) ||
      BigInt(featureContext.slot as number) < BigInt(manifest.txV1Capability.contextSlot)) fail("localnet/Agave/TxV1 capability proof mismatch");
  },
  inspect: inspectDefault,
  openAuthority: openAuthorityDefault,
  latestBlockhash: async (manifest) => { const value = record(record(await rpcCall(manifest.runtime.rpcUrl, "getLatestBlockhash", [{ commitment: "finalized" }]), "blockhash response").value, "blockhash"); return { blockhash: String(value.blockhash), lastValidBlockHeight: BigInt(value.lastValidBlockHeight as number) }; },
  quoteFee: async (manifest, message) => { const result = record(await rpcCall(manifest.runtime.rpcUrl, "getFeeForMessage", [Buffer.from(message).toString("base64"), { commitment: "finalized" }]), "fee response"); if (typeof result.value !== "number" || !Number.isSafeInteger(result.value) || result.value < 0) fail("fee quote missing"); return BigInt(result.value as number); },
  compile: compileMimirBetaTransactionV1,
  sign: partiallySignMimirBetaTransactionV1,
  verify: verifyMimirBetaWalletSignedTransactionV1,
  send: async (manifest, wire) => String(await rpcCall(manifest.runtime.rpcUrl, "sendTransaction", [Buffer.from(wire).toString("base64"), { encoding: "base64", skipPreflight: false, preflightCommitment: "finalized", maxRetries: 0 }])),
  confirm: async (manifest, proof) => { const result = await new Connection(manifest.runtime.rpcUrl, { commitment: "finalized", wsEndpoint: manifest.runtime.wsUrl }).confirmTransaction({ signature: proof.signature, blockhash: proof.blockhash, lastValidBlockHeight: Number(proof.lastValidBlockHeight) }, "finalized"); if (result.value.err !== null) fail("transaction confirmation failed"); },
  getFinalizedTransaction: (manifest, signature) => rpcCall(manifest.runtime.rpcUrl, "getTransaction", [signature, { commitment: "finalized", encoding: "base64", maxSupportedTransactionVersion: 1 }]),
  decode: decodeMimirBetaFinalizedTransactionResponse,
  writeReceipt: (path, contents) => writeFile(path, contents, { encoding: "utf8", flag: "wx", mode: 0o600 }),
};

function parseCli(argv: readonly string[]): { runtimeManifest: string; feed: string; creatorKeypairFile: string; receipt: string } {
  const allowed = new Set(["--runtime-manifest", "--feed", "--creator-keypair-file", "--receipt"]); const values = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 2) { const flag = argv[index]; const value = argv[index + 1]; if (!flag || !allowed.has(flag) || !value || value.startsWith("--") || values.has(flag)) fail("expected exactly four supported flags"); values.set(flag, value); }
  if (values.size !== 4) fail("expected exactly four supported flags");
  return { runtimeManifest: values.get("--runtime-manifest")!, feed: values.get("--feed")!, creatorKeypairFile: values.get("--creator-keypair-file")!, receipt: values.get("--receipt")! };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runMimirBetaCoreTransferQa(parseCli(process.argv.slice(2))).then((receipt) => process.stdout.write(`${receipt.signature}\n`)).catch((error: unknown) => { process.stderr.write(`${error instanceof Error ? error.message : "Core transfer QA failed"}\n`); process.exitCode = 1; });
}
