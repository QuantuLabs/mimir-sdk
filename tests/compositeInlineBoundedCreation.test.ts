import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

// Reuses the creation-stage fixture (not exported) by running its prefix with the inline-bounded cases appended.
const here = fileURLToPath(new URL(".", import.meta.url));
const source = fs.readFileSync(`${here}betaCreationStages.test.ts`, "utf8");
const marker = "// Composite creation classifies each component's tag-65 input";
const cut = source.indexOf(marker);
if (cut < 0) throw new Error("creation-stage fixture marker missing");
const cases = String.raw`
{
  const cpmmPdas = await deriveMimirBetaFeedPdas({ programId: addr(10), feedId: existingCpmmFeedId });
  const [cpmmRing] = await deriveMimirBetaPda({ programId: addr(10), seed: "source_ring",
    values: [addressBytes(existingCpmmFeedId), Uint8Array.of(0), Uint8Array.of(1, 0)] });
  const plannedCalls: Address[] = [];
  const planned = (snapshotSource: number, lastTag: number) => async (feedId: Uint8Array) => {
    plannedCalls.push(bytesAddress(feedId));
    const ix = (tag: number, accounts: readonly Address[]) => ({ programAddress: addr(10),
      accounts: accounts.map((address) => ({ address, isSigner: false, isWritable: true })), data: Uint8Array.of(tag) });
    return { instructions: [ix(77, [creator, cpmmRing]), ix(lastTag, [cpmmPdas.snapshot[0]])], snapshotSource };
  };
  const postRing = atomicRing(compositeSimulationSlot); postRing.set(addressBytes(existingCpmmFeedId), RING_OFFSETS.feedId);
  const postSnapshot = Uint8Array.from(atomicSnapshot(compositeSimulationSlot, 1, existingCpmmFeedId)); postSnapshot[107] = 5;
  const simulationAccountOverrides = new Map([[cpmmRing, postRing], [cpmmPdas.snapshot[0], postSnapshot]].map(([address, data]) =>
    [address as Address, { owner: addr(10), executable: false, lamports: 10n, data: data as Uint8Array }]));
  const inline = async (options: Record<string, unknown>) => {
    const prepared = await creationFixture(1, [creator], "composite", addr(9), { componentCount: 2, compositeCreateClassicPool: cpmmPool,
      ...(options.occupiedCompositeClassic ? { simulationAccountOverrides } : {}), ...options });
    const instructions = prepared.next!.review.instructions;
    const tags = instructions.map(({ dataBase64 }) => fromBase64(dataBase64)[0]);
    const root65 = instructions.find(({ dataBase64 }) => fromBase64(dataBase64)[0] === 65)!;
    const ringWrites = instructions.filter(({ dataBase64, accounts }) => fromBase64(dataBase64)[0] === 77 &&
      accounts.some(({ address }) => address === cpmmRing)).length;
    return { prepared, tags, inputs: root65.accounts.map(({ address }) => address), ringWrites };
  };
  const existing = { successfulCompositeActivation: true, occupiedCompositeClassic: true };

  // I1: an inline CPMM tuple already on-chain whose planned post-refresh is bounded feeds tag 65 its FeedSnapshot.
  const bounded = await inline({ ...existing, classicPublication: planned(5, 83) });
  assert.equal(bounded.prepared.next!.step.stepId, "composite:activate");
  assert.ok(plannedCalls.includes(existingCpmmFeedId), "I1: existing inline component is classified through classicPublication");
  assert.ok(bounded.inputs.includes(cpmmPdas.snapshot[0]) && !bounded.inputs.includes(cpmmRing), "I1: tag 65 takes the inline FeedSnapshot");
  const at83 = bounded.tags.indexOf(83);
  assert.ok(at83 > 0 && bounded.tags[at83 - 1] === 77 && bounded.tags.indexOf(65) > at83, "I1: [77,83] precede tag 65; tags=" + bounded.tags);
  assert.equal(bounded.ringWrites, 1, "I1: the inline canonical ring is written once");
  assert.deepEqual(bounded.prepared.next!.step.expectedWrites.filter(({ address }) => address === cpmmRing || address === cpmmPdas.snapshot[0])
    .map(({ proof }) => proof.kind === "account" && proof.after.exists && proof.after.data.kind === "sdk-codec" ? proof.after.data.codec : null),
  ["bounded-source-ring-v1", "bounded-feed-snapshot-v5"], "I1: receipt state carries the bounded writes");

  // I2: same tuple, planned ring publication: the refreshed ring stays the input.
  const ring = await inline({ ...existing, classicPublication: planned(1, 82) });
  assert.ok(ring.inputs.includes(cpmmRing) && !ring.inputs.includes(cpmmPdas.snapshot[0]), "I2: ring input");
  assert.ok(!ring.tags.includes(83), "I2: no bounded unit");
  assert.equal(ring.ringWrites, 1, "I2: the canonical ring is written once");

  // I3: a brand-new inline tuple keeps the ring input and the one-transaction shape, planner or not.
  const freshWire = async (classicPublication?: ReturnType<typeof planned>) => {
    const wire = { value: null as string | null };
    await assert.rejects(() => creationFixture(1, [creator], "composite", addr(9), { componentCount: 2, compositeCreateClassicPool: cpmmPool,
      simulationWire: wire, ...(classicPublication ? { classicPublication } : {}) }), /captured activation simulation/);
    return decodeMimirInstructions(wire.value!);
  };
  const plannedBefore = plannedCalls.length;
  const fresh = await freshWire(planned(5, 83)); const freshLegacy = await freshWire();
  assert.equal(plannedCalls.length, plannedBefore, "I3: a tuple created in this transaction is not classified");
  assert.deepEqual(fresh.map(({ data, accounts }) => [data[0], accounts]), freshLegacy.map(({ data, accounts }) => [data[0], accounts]),
    "I3: one-transaction instruction list unchanged");
  assert.ok(!fresh.some(({ data }) => data[0] === 83), "I3: no bounded unit for a tuple created in this transaction");

  // I4: classification of an existing inline component fails closed.
  await assert.rejects(() => inline(existing), code("CREATION_CONTEXT_REQUIRED"), "I4: no planner, no ring guess");
  await assert.rejects(() => inline({ ...existing, classicPublication: async () => { throw new MimirBetaError("SIMULATION_FAILED", "planner unavailable"); } }),
    code("SIMULATION_FAILED"), "I4: planner failure propagates");
  const foreign = async (feedId: Uint8Array) => ({ ...(await planned(5, 83)(feedId)), instructions: [(await planned(5, 83)(feedId)).instructions[0]!,
    { programAddress: addr(10), accounts: [{ address: addr(199), isSigner: false, isWritable: true }], data: Uint8Array.of(83) }] });
  await assert.rejects(() => inline({ ...existing, classicPublication: foreign }), code("PLAN_STALE"), "I4: unbound snapshot fails closed");

  // I5: re-planning the configured tuple's activation preserves the hybrid vector and re-schedules the [77,83] renewal.
  const replanned = await inline({ ...existing, classicPublication: planned(5, 83) });
  assert.deepEqual(replanned.inputs, bounded.inputs, "I5: same hybrid vector");
  assert.deepEqual(replanned.tags, bounded.tags, "I5: bounded unit renewed in the activation");
  assert.ok(replanned.prepared.next!.step.expectedWrites.some(({ address }) => address === cpmmPdas.snapshot[0]), "I5: snapshot renewal is a reviewed write");
}
console.log("composite inline bounded creation tests passed");
`;
const generated = `${here}.compositeInlineBoundedCreation.generated.test.ts`;
fs.writeFileSync(generated, source.slice(0, cut) + cases);
try { await import(pathToFileURL(generated).href); } finally { fs.rmSync(generated, { force: true }); }
