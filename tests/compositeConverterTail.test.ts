import assert from "node:assert/strict";
import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import * as I from "../src/instructions.js";
import * as C from "../src/consumer.js";
import * as P from "../src/pda.js";
import * as K from "../src/constants.js";

const pk = (n: number) => new PublicKey(new Uint8Array(32).fill(n));
const feed = Buffer.alloc(32, 31), convFeed = Buffer.alloc(32, 32);
const program = K.MIMIR_MAINNET_PROGRAM_ID;
const payer = pk(42), componentConfigs = [pk(43), pk(44)], componentRings = [pk(45), pk(46)];
const converterConfigs = [pk(47), pk(48)], converterRings = [pk(49), pk(50)];
const [registry] = P.findOracleRegistryPda(0, program), [adminConfig] = P.findAdminConfigPda(1, program);
const [snapshot] = P.findCompositeSnapshotPda(feed, program), [configAddress] = P.findCompositeFeedConfigPda(feed, program);
const [converterSnapshot] = P.findFeedSnapshotPda(convFeed, program);
const config = { compositeFeedId: feed, componentCount: 2, solConversionSourceConfig: converterConfigs[0]!.toBytes(),
  quoteMint: K.MIMIR_MAINNET_USDC_MINT.toBytes(),
  components: componentConfigs.map((k, n) => ({ feedId: Buffer.alloc(32, 71 + n), sourceConfig: k.toBytes() })) };
const refresh = { compositeFeedId: feed, expectedConfigRevision: 1n, expectedPrevSnapshotRevision: 0n, expectedNewSnapshotRevision: 1n,
  componentCount: 2, expectedComponentSourceConfigRevisions: [1n, 1n], maxRefreshFeeLamports: 1_000n };
const tag65 = () => I.createRefreshCompositeSnapshotV1Instruction({ payer, registry, adminConfig, treasury: pk(51), config, refresh,
  componentSourceRings: componentRings, solUsdConversion: { snapshot: converterSnapshot, feedId: convFeed }, programId: program } as never);
const header = { feedId: convFeed, maxObservationAgeSlots: 10, expectedPrevSnapshotRevision: 1n, expectedNewSnapshotRevision: 2n,
  sourceCount: 2, expectedSourceSetRevision: 1n, expectedPlanHash: Buffer.alloc(32, 9) };
const publicationArgs = { snapshot: converterSnapshot, feedConfig: pk(52), registry, sourcingPlan: pk(53),
  sources: converterConfigs.map((k, n) => ({ sourceConfig: k, sourceRing: converterRings[n]! })), refresh: header, programId: program };
const raw77 = (ring: PublicKey, source: PublicKey, index: number, metaCount = 9) => {
  const data = Buffer.alloc(1 + K.REFRESH_SOURCE_RING_V1_LEN); data[0] = 77;
  convFeed.copy(data, 1); data[33] = index; data.writeUInt16LE(1, 34); data.writeUInt16LE(1, 36);
  data.writeBigUInt64LE(1n, 38); data.writeBigUInt64LE(1n, 46); header.expectedPlanHash.copy(data, 62);
  return new TransactionInstruction({ programId: program, data, keys: [{ pubkey: payer, isSigner: true, isWritable: true },
    { pubkey: ring, isSigner: false, isWritable: true }, { pubkey: source, isSigner: false, isWritable: false },
    ...Array.from({ length: metaCount - 4 }, (_, n) => ({ pubkey: pk(100 + n), isSigner: false, isWritable: false })),
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }] });
};
const updates = converterRings.map((r, n) => raw77(r, converterConfigs[n]!, n));
const componentUpdates = componentRings.map((r, n) => raw77(r, componentConfigs[n]!, n));
const consumer = new TransactionInstruction({ programId: pk(59), data: Buffer.from([1]), keys: [
  { pubkey: snapshot, isSigner: false, isWritable: false }, { pubkey: configAddress, isSigner: false, isWritable: false }] });
const read = (preReadInstructions: TransactionInstruction[]) => C.createMimirCompositeRefreshReadConsumerInstructions({
  compositeSnapshot: snapshot, compositeConfig: configAddress, consumerInstruction: consumer, preReadInstructions, programId: program });
const copyIx = (ix: TransactionInstruction, keys = ix.keys) => new TransactionInstruction({ programId: ix.programId, keys, data: ix.data });
const flip = (ix: TransactionInstruction, index: number, flag: "isSigner" | "isWritable") =>
  copyIx(ix, ix.keys.map((m, n) => (n === index ? { ...m, [flag]: !m[flag] } : { ...m })));
const recipe = (pub: TransactionInstruction, prefix = updates) => [...prefix, pub, ...componentUpdates, tag65()];
const ok = (label: string, ixs: TransactionInstruction[]) => assert.doesNotThrow(() => read(ixs), label);
const bad = (label: string, ixs: TransactionInstruction[]) => assert.throws(() => read(ixs), /InvalidMimirAtomicRefreshInstruction/, label);

const tag82 = I.createRefreshClassicAtomicLiteSnapshotV1Instruction(publicationArgs);
const tag83 = I.createRefreshClassicMixedBoundedSnapshotV1Instruction({ ...publicationArgs, refresh: { ...header, proofs: [{ kind: 0 }, { kind: 0 }] } });
const quiet83 = I.createRefreshClassicMixedBoundedSnapshotV1Instruction({ ...publicationArgs,
  sources: publicationArgs.sources.map((source, index) => index === 0
    ? { ...source, quiet: { temporalModule: pk(62), sourceProgram: pk(63), sourceProgramData: pk(64) } } : source),
  refresh: { ...header, proofs: [{ kind: 4 }, { kind: 0 }] } });
const native83 = I.createRefreshClassicMixedBoundedSnapshotV1Instruction({ ...publicationArgs,
  sources: publicationArgs.sources.map((source, index) => index === 0
    ? { ...source, executionNative: { adapterVersion: 0, accounts: [pk(66), pk(67), pk(68), pk(69)] } } : source),
  refresh: { ...header, proofs: [{ kind: 2, openingMode: "execution" }, { kind: 0 }] } as never });
const withKeys = (ix: TransactionInstruction, keys: Record<number, PublicKey>) =>
  copyIx(ix, ix.keys.map((m, n) => (keys[n] ? { ...m, pubkey: keys[n]! } : m)));
const quietUpdates = [flip(withKeys(raw77(converterRings[0]!, converterConfigs[0]!, 0, 13), { 9: pk(62), 10: pk(63), 11: pk(64) }), 9, "isWritable"), updates[1]!];
const nativePositions = I.mixedExecutionNativeTag77Positions(2, 0, 12)!;
const nativeUpdates = [withKeys(raw77(converterRings[0]!, converterConfigs[0]!, 0, 12),
  Object.fromEntries(nativePositions.map((position, n) => [position, pk(66 + n)]))), updates[1]!];

for (const pub of [tag82, tag83]) {
  ok(`tag${pub.data[0]} canonical`, recipe(pub));
  bad(`tag${pub.data[0]} missing first prefix`, recipe(pub, [updates[1]!]));
  bad(`tag${pub.data[0]} empty prefix`, recipe(pub, []));
  bad(`tag${pub.data[0]} component substituted for first prefix`, [componentUpdates[0]!, updates[1]!, pub, componentUpdates[1]!, tag65()]);
}
ok("tag83 kind4 quiet tail", recipe(quiet83, quietUpdates));
ok("tag83 kind4 quiet module writable promotion", recipe(flip(quiet83, 9, "isWritable"), quietUpdates));
ok("tag83 execution-native tail", recipe(native83, nativeUpdates));
bad("tag83 execution-native tail short", recipe(copyIx(native83, native83.keys.slice(0, -1)), nativeUpdates));
bad("tag83 execution-native tail writable", recipe(flip(native83, 11, "isWritable"), nativeUpdates));
bad("tag83 arbitrary extra tail", recipe(copyIx(tag83, [...tag83.keys, { pubkey: pk(61), isSigner: false, isWritable: false }])));
bad("tag83 signer extra tail", recipe(copyIx(tag83, [...tag83.keys, { pubkey: pk(61), isSigner: true, isWritable: false }])));
bad("tag83 kind4 quiet tail missing", recipe(copyIx(quiet83, quiet83.keys.slice(0, 9)), quietUpdates));
for (const index of [9, 10, 11]) bad(`tag83 kind4 quiet tail ${index} signer`, recipe(flip(quiet83, index, "isSigner"), quietUpdates));
for (const index of [10, 11]) bad(`tag83 kind4 quiet tail ${index} writable`, recipe(flip(quiet83, index, "isWritable"), quietUpdates));
bad("tag83 kind4 quiet module wrong key", recipe(withKeys(quiet83, { 9: pk(65) }), quietUpdates));
bad("tag83 execution-native tail wrong key", recipe(withKeys(native83, { 9: pk(65) }), nativeUpdates));
bad("tag83 execution-native tail swapped", recipe(withKeys(native83, { 9: native83.keys[10]!.pubkey, 10: native83.keys[9]!.pubkey }), nativeUpdates));

const orca = new PublicKey("whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc"), orcaData = new PublicKey("CtXfPzz36dH5Ws4UYKZvrQ1Xqzn42ecDW6y8NKuiN8nD");
const marker83 = I.createRefreshClassicMixedBoundedSnapshotV1Instruction({ ...publicationArgs,
  sources: publicationArgs.sources.map((source, index) => index === 0
    ? { ...source, quiet: { temporalModule: pk(62), sourceProgram: orca, sourceProgramData: orcaData } } : source),
  refresh: { ...header, proofs: [{ kind: 7 }, { kind: 0 }] } });
const markerUpdates = [withKeys(raw77(converterRings[0]!, converterConfigs[0]!, 0, 14), { 8: pk(62) }), updates[1]!];
ok("tag83 kind7 marker tail 14", recipe(marker83, markerUpdates));
bad("tag83 kind7 pool writable", recipe(flip(marker83, 9, "isWritable"), markerUpdates));
bad("tag83 kind7 prefix 11 accounts", recipe(marker83, [withKeys(raw77(converterRings[0]!, converterConfigs[0]!, 0, 11), { 8: pk(62) }), updates[1]!]));
for (const flag of ["isSigner", "isWritable"] as const) {
  bad(`tag83 kind7 prefix pool ${flag}`, recipe(marker83, [flip(markerUpdates[0]!, 8, flag), updates[1]!]));
  for (const pub of [tag82, tag83]) bad(`tag${pub.data[0]} prefix adapter ${flag}`, recipe(pub, [flip(updates[0]!, 6, flag), updates[1]!]));
}
bad("tag83 kind4 prefix module read-only", recipe(quiet83, [flip(quietUpdates[0]!, 9, "isWritable"), updates[1]!]));
bad("tag83 kind4 prefix program writable", recipe(quiet83, [flip(quietUpdates[0]!, 10, "isWritable"), updates[1]!]));
const point65 = I.createRefreshCompositeSnapshotV1Instruction({ payer, registry, adminConfig, treasury: pk(51), config, refresh,
  componentSourceRings: componentRings, solUsdConversion: { snapshot: converterSnapshot, feedId: convFeed }, currentPointComponents: true, programId: program } as never);
ok("tag83 kind7 marker tail point/sysvar", [...markerUpdates, marker83, ...componentUpdates, point65]);
bad("tag83 kind7 wrong pool", recipe(withKeys(marker83, { 9: pk(65) }), markerUpdates));
bad("tag83 kind7 wrong program", recipe(withKeys(marker83, { 10: pk(65) }), markerUpdates));
bad("tag83 kind7 wrong program data", recipe(withKeys(marker83, { 11: pk(65) }), markerUpdates));
bad("tag83 kind7 program swapped", recipe(withKeys(marker83, { 10: orcaData, 11: orca }), markerUpdates));
for (const index of [9, 10, 11]) bad(`tag83 kind7 tail ${index} signer`, recipe(flip(marker83, index, "isSigner"), markerUpdates));
bad("tag83 kind7 tail missing", recipe(copyIx(marker83, marker83.keys.slice(0, 9)), markerUpdates));
bad("tag83 kind7 prefix 13 accounts", recipe(marker83, [withKeys(raw77(converterRings[0]!, converterConfigs[0]!, 0, 13), { 8: pk(62) }), updates[1]!]));

const strong = I.createStrongOnlyBRefreshInstruction({ ...publicationArgs, sourceConfig: converterConfigs[0]!, sourceRing: converterRings[0]!,
  sourceIndex: 0, refresh: { ...header, sourceCount: 1 } } as never);
const strongRecipe = (ix: TransactionInstruction) => [updates[0]!, ix, ...componentUpdates, tag65()];
ok("strong OnlyB canonical", strongRecipe(strong));
bad("strong OnlyB wrong module", strongRecipe(copyIx(strong, strong.keys.map((m, n) => (n === 6 ? { ...m, pubkey: pk(65) } : m)))));
bad("strong OnlyB wrong witness", strongRecipe(copyIx(strong, strong.keys.map((m, n) => (n === 7 ? { ...m, pubkey: pk(65) } : m)))));
const aliasConfig = { ...config, components: [{ feedId: convFeed, sourceConfig: converterConfigs[0]!.toBytes() }, config.components[1]!] };
const alias65 = I.createRefreshCompositeSnapshotV1Instruction({ payer, registry, adminConfig, treasury: pk(51), config: aliasConfig, refresh,
  componentSourceRings: [converterRings[0]!, componentRings[1]!], solUsdConversion: { snapshot: converterSnapshot, feedId: convFeed }, programId: program } as never);
for (const pub of [tag82, tag83]) {
  ok(`tag${pub.data[0]} component shares converter source`, [...updates, pub, componentUpdates[1]!, alias65]);
  bad(`tag${pub.data[0]} shared source missing prefix`, [updates[1]!, pub, componentUpdates[1]!, alias65]);
}
ok("strong OnlyB component shares converter source", [updates[0]!, strong, componentUpdates[1]!, alias65]);
console.log("composite converter tail tests passed");
