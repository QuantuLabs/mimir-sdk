#!/usr/bin/env node
import assert from "node:assert/strict";
import { runSampledTemporalVectorParity } from "../tests/sampledTemporalVectors.mjs";

const browser = await import(new URL("../dist/browser/beta.js", import.meta.url));
const checks = runSampledTemporalVectorParity(browser, new URL("../tests/fixtures/n536", import.meta.url).pathname);
assert.equal(checks, 184);
console.log(`browser sampled temporal vectors: ${checks} checks`);
