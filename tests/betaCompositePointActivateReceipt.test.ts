import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  authenticateMimirBetaReviewedStep,
  createExpectedWritesHash,
  createReviewHash,
  createStepIntentHash,
  type MimirBetaStageReceipt,
} from "../src/beta/review.js";

const receipt = JSON.parse(readFileSync(new URL("./fixtures/compositePointActivateReceipt.json", import.meta.url), "utf8")) as MimirBetaStageReceipt;
assert.equal((await authenticateMimirBetaReviewedStep(receipt)).reviewHash, receipt.reviewHash);

async function reseal(forged: any) {
  forged.reviewedStep.review.expectedWrites = forged.reviewedStep.step.expectedWrites;
  forged.expectedWritesHash = await createExpectedWritesHash(forged.reviewedStep.step.expectedWrites);
  forged.reviewedStep.review.expectedWritesHash = forged.expectedWritesHash;
  forged.stepIntentHash = await createStepIntentHash({ draftHash: forged.draftHash, step: forged.reviewedStep.step, expectedWritesHash: forged.expectedWritesHash });
  forged.reviewedStep.review.stepIntentHash = forged.stepIntentHash;
  const { canonicalReviewJson, reviewHash } = await createReviewHash(forged.reviewedStep.review);
  Object.assign(forged.reviewedStep, { canonicalReviewJson, reviewHash });
  forged.reviewHash = reviewHash;
  return forged;
}

function temporalOf(forged: any) {
  return forged.reviewedStep.step.expectedWrites.find((write: any) => write.proof.after?.data?.codec === "sampled-temporal-v4");
}

function temporalModules(forged: any) {
  return forged.reviewedStep.step.expectedWrites.filter((write: any) => write.proof.after?.data?.codec === "sampled-temporal-v4");
}

function temporalAccounts(forged: any) {
  const address = temporalOf(forged).address;
  return forged.reviewedStep.review.instructions.flatMap((instruction: any) =>
    instruction.accounts.filter((account: any) => account.address === address));
}

const mutations: Array<(forged: any) => void> = [
  (forged) => { temporalOf(forged).address = "11111111111111111111111111111111"; },
  (forged) => { for (const account of temporalAccounts(forged)) account.isSigner = true; },
  (forged) => { for (const account of temporalAccounts(forged)) account.isWritable = false; },
  (forged) => {
    for (const instruction of forged.reviewedStep.review.instructions) {
      const data = Buffer.from(instruction.dataBase64, "base64");
      if (data[0] === 77) { data[0] = 78; instruction.dataBase64 = data.toString("base64"); }
    }
  },
  (forged) => { const [a, b] = temporalModules(forged); [a.address, b.address] = [b.address, a.address]; },
  (forged) => {
    const [a, b] = temporalModules(forged).map((write: any) => write.proof.after.data.sampledTransition);
    [a.ring, b.ring] = [b.ring, a.ring];
  },
  (forged) => { delete temporalOf(forged).proof.after.data.sampledTransition; },
  (forged) => { temporalOf(forged).proof.after.data.length = 1; temporalOf(forged).dataLengthAfter = 1; },
  (forged) => { temporalOf(forged).proof.after.executable = true; },
  (forged) => { delete temporalOf(forged).proof.after.data.sampledTransition.temporalMode; },
  (forged) => { temporalOf(forged).proof.after.data.length = 160; temporalOf(forged).dataLengthAfter = 160; },
  (forged) => {
    const [a, b] = temporalModules(forged); a.proof.after.data.length = 160; a.dataLengthAfter = 160;
    a.proof.after.data.sampledTransition.ring = b.proof.after.data.sampledTransition.ring;
  },
  (forged) => {
    temporalOf(forged).address = forged.reviewedStep.step.expectedWrites.find((write: any) => write.proof.after?.data?.codec === "source-ring-v1").address;
  },
];
for (const mutate of mutations) {
  const forged = structuredClone(receipt) as any;
  mutate(forged);
  const resealed = await reseal(forged);
  assert.equal(resealed.signature, receipt.signature);
  await assert.rejects(authenticateMimirBetaReviewedStep(resealed));
}
console.log("beta composite point activate receipt tests passed");
