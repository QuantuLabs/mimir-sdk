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
const damm = K.METEORA_DAMM_V2_PROGRAM_ID, dammData = new PublicKey("AUh8bm2XsMfex3KjYGcM3G4uBqUNSDw6HEhWaWMYnyPH");
const cpmm = new PublicKey("CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C"), cpmmData = new PublicKey("DMawCQzbgNTmbzaESc7o6pvL1KAeetY8zA7jNpzntHhU");
const c77 = (index: number, adapterType: number, adapterAccounts: PublicKey[], temporal?: { version: number; program: PublicKey; programData: PublicKey }) => {
  return I.createRefreshSourceRingV1Instruction({ payer, sourceRing: converterRings[index]!, sourceConfig: converterConfigs[index]!,
    feedConfig: publicationArgs.feedConfig, sourcingPlan: publicationArgs.sourcingPlan, registry, adapterType, adapterVersion: 0, adapterAccounts,
    sourceTemporalRoles: temporal && { module: P.findSourceTemporalPda(convFeed, index, temporal.version, program)[0], sourceProgram: temporal.program, sourceProgramData: temporal.programData },
    refresh: { feedId: convFeed, sourceIndex: index, ringVersion: 1, minSlotGap: 1, expectedSourceConfigRevision: 1n, expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 0n, expectedPlanHash: header.expectedPlanHash },
    membershipProof: { sourceSetSiblings: [0, 1, 2].map(() => Buffer.alloc(32)), accountsSiblings: [0, 1, 2].map(() => Buffer.alloc(32)) },
    programId: program });
};
const accounts = (start: number, count: number) => Array.from({ length: count }, (_, n) => pk(start + n));
const updates = [c77(0, 0, accounts(100, 4)), c77(1, 0, accounts(110, 4))];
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
const withKeys = (ix: TransactionInstruction, keys: Record<number, PublicKey>) =>
  copyIx(ix, ix.keys.map((m, n) => (keys[n] ? { ...m, pubkey: keys[n]! } : m)));
const quietUpdates = [c77(0, 7, accounts(120, 3), { version: 1, program: damm, programData: dammData }), updates[1]!];
const nativeUpdates = [c77(0, 2, [pk(68), pk(69), pk(66), pk(130), pk(67)]), updates[1]!];
const quiet83 = I.createRefreshClassicMixedBoundedSnapshotV1Instruction({ ...publicationArgs,
  sources: publicationArgs.sources.map((source, index) => index === 0
    ? { ...source, quiet: { temporalModule: quietUpdates[0]!.keys[9]!.pubkey, sourceProgram: damm, sourceProgramData: dammData } } : source),
  refresh: { ...header, proofs: [{ kind: 4 }, { kind: 0 }] } });
const native83 = I.createRefreshClassicMixedBoundedSnapshotV1Instruction({ ...publicationArgs,
  sources: publicationArgs.sources.map((source, index) => index === 0
    ? { ...source, executionNative: { adapterVersion: 0, accounts: [pk(66), pk(67), pk(68), pk(69)] } } : source),
  refresh: { ...header, proofs: [{ kind: 2, openingMode: "execution" }, { kind: 0 }] } as never });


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
const markerUpdates = [c77(0, 0, [pk(140), pk(141), pk(62), pk(143), pk(144), pk(145), pk(146)]), updates[1]!];
ok("tag83 kind7 marker tail 14", recipe(marker83, markerUpdates));
bad("tag83 kind7 pool writable", recipe(flip(marker83, 9, "isWritable"), markerUpdates));
bad("tag83 kind7 prefix 11 accounts", recipe(marker83, [c77(0, 0, [pk(140), pk(141), pk(62), pk(143)]), updates[1]!]));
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
bad("tag83 kind7 prefix 13 accounts", recipe(marker83, [copyIx(markerUpdates[0]!, markerUpdates[0]!.keys.filter((_, n) => n !== 12)), updates[1]!]));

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

const clock = new PublicKey("SysvarC1ock11111111111111111111111111111111");
for (const pub of [tag82, tag83]) {
  for (const index of [3, 4, 5]) bad(`tag${pub.data[0]} prefix header ${index} not bound`, recipe(pub, [withKeys(updates[0]!, { [index]: clock }), updates[1]!]));
}
const quietSource = (prefix: TransactionInstruction, module: number, kind: number) => I.createRefreshClassicMixedBoundedSnapshotV1Instruction({ ...publicationArgs,
  sources: publicationArgs.sources.map((source, index) => index === 0
    ? { ...source, quiet: { temporalModule: prefix.keys[module]!.pubkey, sourceProgram: prefix.keys[module + 1]!.pubkey, sourceProgramData: prefix.keys[module + 2]!.pubkey } } : source),
  refresh: { ...header, proofs: [{ kind }, { kind: 0 }] } as never });
const cpmm5 = c77(0, 2, accounts(150, 5), { version: 2, program: cpmm, programData: cpmmData });
ok("tag83 kind5 cpmm quiet", recipe(quietSource(cpmm5, 12, 5), [cpmm5, updates[1]!]));
for (const kind of [9, 10]) {
  const amm = c77(0, 4, accounts(160, 6)), pump = c77(0, 6, accounts(170, 7));
  ok(`tag83 kind${kind} amm16`, recipe(quietSource(amm, 13, kind), [amm, updates[1]!]));
  ok(`tag83 kind${kind} pump17`, recipe(quietSource(pump, 14, kind), [pump, updates[1]!]));
  bad(`tag83 kind${kind} amm16 system moved`, recipe(quietSource(amm, 13, kind), [copyIx(amm, [...amm.keys.slice(0, 12), ...amm.keys.slice(13), amm.keys[12]!]), updates[1]!]));
}
ok("tag82 temporal prefix", recipe(tag82, quietUpdates));
ok("strong OnlyB temporal prefix", strongRecipe(strong).map((ix, n) => (n === 0 ? quietUpdates[0]! : ix)));
const serializedCpmm = (oracle: PublicKey) => I.createRefreshClassicMixedBoundedSnapshotV1Instruction({ ...publicationArgs, refresh: { ...header, proofs: [{ kind: 2,
  oraclePubkey: oracle.toBytes(), oldTimestamp: 1n, newTimestamp: 2n, selectedOldCumulative: 1n, selectedNewCumulative: 2n, lowerX64: 1n, upperX64: 2n }, { kind: 0 }] } as never });
const serialized83 = serializedCpmm(pk(67));
ok("tag83 serialized cpmm 12", recipe(serialized83, nativeUpdates));
bad("tag83 serialized cpmm oracle not bound", recipe(serializedCpmm(pk(70)), nativeUpdates));
const nativePrefix = nativeUpdates[0]!;
bad("tag83 serialized cpmm 13", recipe(serialized83, [copyIx(nativePrefix, [...nativePrefix.keys.slice(0, -1), { pubkey: clock, isSigner: false, isWritable: false }, nativePrefix.keys.at(-1)!]), updates[1]!]));
console.log("composite converter tail tests passed");
