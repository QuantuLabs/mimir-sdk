import assert from "node:assert/strict";
import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import * as I from "../src/instructions.js";
import * as C from "../src/consumer.js";
import * as P from "../src/pda.js";
import * as K from "../src/constants.js";

const pk = (n: number) => new PublicKey(new Uint8Array(32).fill(n));
const feed = Buffer.alloc(32, 31), convFeed = Buffer.alloc(32, 32);
const program = new PublicKey(K.MIMIR_MAINNET_PROGRAM_ID.toBytes());
const componentFeeds = [Buffer.alloc(32, 71), Buffer.alloc(32, 72)];
const payer = pk(42), componentConfigs = componentFeeds.map((f) => P.findSourceConfigPda(f, 0, program)[0]), componentRings = componentFeeds.map((f) => P.findSourceRingPda(f, 0, 1, program)[0]);
const converterConfigs = [0, 1].map((n) => P.findSourceConfigPda(convFeed, n, program)[0]), converterRings = [0, 1].map((n) => P.findSourceRingPda(convFeed, n, 1, program)[0]);
const [registry] = P.findOracleRegistryPda(0, program), [adminConfig] = P.findAdminConfigPda(1, program);
const [snapshot] = P.findCompositeSnapshotPda(feed, program), [configAddress] = P.findCompositeFeedConfigPda(feed, program);
const [converterSnapshot] = P.findFeedSnapshotPda(convFeed, program);
const config = { compositeFeedId: feed, componentCount: 2, solConversionSourceConfig: converterConfigs[0]!.toBytes(),
  quoteMint: K.MIMIR_MAINNET_USDC_MINT.toBytes(),
  components: componentConfigs.map((k, n) => ({ feedId: componentFeeds[n]!, sourceConfig: k.toBytes() })) };
const refresh = { compositeFeedId: feed, expectedConfigRevision: 1n, expectedPrevSnapshotRevision: 0n, expectedNewSnapshotRevision: 1n,
  componentCount: 2, expectedComponentSourceConfigRevisions: [1n, 1n], maxRefreshFeeLamports: 1_000n };
const tag65 = () => I.createRefreshCompositeSnapshotV1Instruction({ payer, registry, adminConfig, treasury: pk(51), config, refresh,
  componentSourceRings: componentRings, solUsdConversion: { snapshot: converterSnapshot, feedId: convFeed }, programId: program } as never);
const header = { feedId: convFeed, maxObservationAgeSlots: 10, expectedPrevSnapshotRevision: 1n, expectedNewSnapshotRevision: 2n,
  sourceCount: 2, expectedSourceSetRevision: 1n, expectedPlanHash: Buffer.alloc(32, 9) };
const publicationArgs = { snapshot: converterSnapshot, feedConfig: P.findFeedConfigPda(convFeed, program)[0], registry, sourcingPlan: P.findSourcingPlanPda(convFeed, 0, 0, program)[0],
  sources: converterConfigs.map((k, n) => ({ sourceConfig: k, sourceRing: converterRings[n]! })), refresh: header, programId: program };
const damm = K.METEORA_DAMM_V2_PROGRAM_ID, dammData = new PublicKey("AUh8bm2XsMfex3KjYGcM3G4uBqUNSDw6HEhWaWMYnyPH");
const cpmm = new PublicKey("CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C"), cpmmData = new PublicKey("DMawCQzbgNTmbzaESc7o6pvL1KAeetY8zA7jNpzntHhU");
type Temporal = { version: number; program: PublicKey; programData: PublicKey };
const c77 = (index: number, adapterType: number, adapterAccounts: PublicKey[], temporal?: Temporal) =>
  b77(convFeed, index, converterRings[index]!, publicationArgs.sourcingPlan, adapterType, adapterAccounts, temporal);
const b77 = (feedId: Buffer, index: number, sourceRing: PublicKey, sourcingPlan: PublicKey, adapterType: number, adapterAccounts: PublicKey[], temporal?: Temporal) => {
  return I.createRefreshSourceRingV1Instruction({ payer, sourceRing, sourceConfig: P.findSourceConfigPda(feedId, index, program)[0],
    feedConfig: P.findFeedConfigPda(feedId, program)[0], sourcingPlan, registry, adapterType, adapterVersion: 0, adapterAccounts,
    sourceTemporalRoles: temporal && { module: P.findSourceTemporalPda(feedId, index, temporal.version, program)[0], sourceProgram: temporal.program, sourceProgramData: temporal.programData },
    refresh: { feedId, sourceIndex: index, ringVersion: 1, minSlotGap: 1, expectedSourceConfigRevision: 1n, expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 0n, expectedPlanHash: header.expectedPlanHash },
    membershipProof: { sourceSetSiblings: [0, 1, 2].map(() => Buffer.alloc(32)), accountsSiblings: [0, 1, 2].map(() => Buffer.alloc(32)) },
    programId: program });
};
const accounts = (start: number, count: number) => Array.from({ length: count }, (_, n) => pk(start + n));
const updates = [c77(0, 0, accounts(100, 4)), c77(1, 0, accounts(110, 4))];
const componentUpdates = componentRings.map((r, n) => b77(componentFeeds[n]!, 0, r, P.findSourcingPlanPda(componentFeeds[n]!, 0, 0, program)[0], 0, accounts(180 + n * 4, 4)));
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

const componentShapes = (n: number) => ({
  amm16: b77(componentFeeds[n]!, 0, componentRings[n]!, P.findSourcingPlanPda(componentFeeds[n]!, 0, 0, program)[0], 4, accounts(190, 6)),
  pump17: b77(componentFeeds[n]!, 0, componentRings[n]!, P.findSourcingPlanPda(componentFeeds[n]!, 0, 0, program)[0], 6, accounts(200, 7)),
  cpmm15: b77(componentFeeds[n]!, 0, componentRings[n]!, P.findSourcingPlanPda(componentFeeds[n]!, 0, 0, program)[0], 2, accounts(210, 5), { version: 2, program: cpmm, programData: cpmmData }),
});
for (const tail of [tag65(), point65]) {
  const label = tail === point65 ? "point/sysvar" : "ordinary";
  ok(`components pump17 + amm16 ${label}`, [...updates, tag83, componentShapes(0).pump17, componentShapes(1).amm16, tail]);
  ok(`components cpmm15 + pump17 ${label}`, [...updates, tag83, componentShapes(0).cpmm15, componentShapes(1).pump17, tail]);
  const amm = componentShapes(0).amm16;
  bad(`component amm16 system last ${label}`, [...updates, tag83, copyIx(amm, [...amm.keys.slice(0, 12), ...amm.keys.slice(13), amm.keys[12]!]), componentUpdates[1]!, tail]);
  bad(`component wrong feed config ${label}`, [...updates, tag83, withKeys(componentUpdates[0]!, { 3: clock }), componentUpdates[1]!, tail]);
  bad(`component wrong registry ${label}`, [...updates, tag83, withKeys(componentUpdates[0]!, { 5: clock }), componentUpdates[1]!, tail]);
}
const sharedShapes = {
  cpmm5: c77(0, 2, accounts(150, 5), { version: 2, program: cpmm, programData: cpmmData }),
  amm16: c77(0, 4, accounts(160, 6)),
  pump17: c77(0, 6, accounts(170, 7)),
};
const pointAlias65 = I.createRefreshCompositeSnapshotV1Instruction({ payer, registry, adminConfig, treasury: pk(51), config: aliasConfig, refresh,
  componentSourceRings: [converterRings[0]!, componentRings[1]!], solUsdConversion: { snapshot: converterSnapshot, feedId: convFeed }, currentPointComponents: true, programId: program } as never);
for (const [name, prefix] of Object.entries(sharedShapes)) {
  const module = name === "cpmm5" ? 12 : name === "amm16" ? 13 : 14;
  const kinds = name === "cpmm5" ? [5] : [9, 10];
  for (const kind of kinds) for (const tail of [alias65, pointAlias65]) {
    ok(`shared ${name} kind${kind} ${tail === pointAlias65 ? "point/sysvar" : "ordinary"}`, [prefix, updates[1]!, quietSource(prefix, module, kind), componentUpdates[1]!, tail]);
  }
}
for (const pub of [tag82, tag83]) {
  bad(`tag${pub.data[0]} feed config co-bound to clock`, recipe(withKeys(pub, { 1: clock }), updates.map((u) => withKeys(u, { 3: clock }))));
  bad(`tag${pub.data[0]} wrong snapshot`, recipe(withKeys(pub, { 0: clock }), updates));
  bad(`tag${pub.data[0]} prefix wrong source config`, recipe(withKeys(pub, { 4: clock }), [withKeys(updates[0]!, { 2: clock }), updates[1]!]));
}
for (const index of [1, 2, 3, 4, 5]) bad(`tag65 underived key ${index}`, recipe(tag83).map((ix, n, all) => (n === all.length - 1 ? withKeys(ix, { [index]: clock }) : ix)));
const fused72 = I.createRefreshFeedTwapFromRingsAndSnapshotInstruction({ snapshot: converterSnapshot, feedConfig: publicationArgs.feedConfig, registry,
  sourcingPlan: publicationArgs.sourcingPlan, feedTwap: P.findFeedTwapPda(convFeed, 0, program)[0], sourceConfigs: converterConfigs, sourceRings: converterRings,
  refresh: { twapPolicy: { expectedFeedId: convFeed, twapVersion: 0, maxObservationAgeSlots: 10, minSourceCount: 2, expectedPrevRevision: 1n, expectedNewRevision: 2n },
    maxTwapAgeSlots: 10, expectedPrevSnapshotRevision: 0n, expectedNewSnapshotRevision: 1n, sourceCount: 2 }, programId: program });
for (const tail of [tag65(), point65]) {
  const label = tail === point65 ? "point/sysvar" : "ordinary";
  ok(`fused72 prefix ${label}`, [updates[0]!, fused72, ...componentUpdates, tail]);
  bad(`fused72 nine-meta prefix ${label}`, [copyIx(updates[0]!, updates[0]!.keys.slice(0, 9)), fused72, ...componentUpdates, tail]);
  bad(`fused72 prefix wrong feed config ${label}`, [withKeys(updates[0]!, { 3: clock }), fused72, ...componentUpdates, tail]);
  bad(`component rings swapped ${label}`, [...updates, tag83, ...[b77(componentFeeds[0]!, 0, componentRings[1]!, componentUpdates[0]!.keys[4]!.pubkey, 0, accounts(180, 4)),
    b77(componentFeeds[1]!, 0, componentRings[0]!, componentUpdates[1]!.keys[4]!.pubkey, 0, accounts(184, 4))],
    I.createRefreshCompositeSnapshotV1Instruction({ payer, registry, adminConfig, treasury: pk(51), config, refresh, componentSourceRings: [componentRings[1]!, componentRings[0]!],
      solUsdConversion: { snapshot: converterSnapshot, feedId: convFeed }, currentPointComponents: tail === point65, programId: program } as never)]);
  bad(`component plans co-bound to clock ${label}`, [...updates, tag83, ...componentUpdates.map((u) => withKeys(u, { 4: clock })), tail]);
}
const swappedRings = updates.map((u, n) => withKeys(u, { 1: converterRings[1 - n]! }));
const swappedArgs = { ...publicationArgs, sources: publicationArgs.sources.map((source, n) => ({ ...source, sourceRing: converterRings[1 - n]! })) };
bad("tag82 converter rings swapped", recipe(I.createRefreshClassicAtomicLiteSnapshotV1Instruction(swappedArgs), swappedRings));
bad("tag83 converter rings swapped", recipe(I.createRefreshClassicMixedBoundedSnapshotV1Instruction({ ...swappedArgs, refresh: { ...header, proofs: [{ kind: 0 }, { kind: 0 }] } }), swappedRings));
export function assertConverterPlanCoBoundToClockRejected(): void {
  for (const pub of [tag82, tag83]) bad(`tag${pub.data[0]} converter plan co-bound to clock`, recipe(withKeys(pub, { 3: clock }), updates.map((u) => withKeys(u, { 4: clock }))));
}
assertConverterPlanCoBoundToClockRejected();
console.log("composite converter tail tests passed");
