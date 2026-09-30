import { sha256 } from "@noble/hashes/sha256";
import type { MimirShadowReadPlan, MimirShadowSourceSet } from "../types.js";

const encoder = new TextEncoder();

export function canonicalJson(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value) || !Number.isInteger(value)) throw new Error("NONCANONICAL_NUMBER");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(",")}}`;
  }
  throw new Error("NONCANONICAL_VALUE");
}

function concat(left: Uint8Array, right: Uint8Array): Uint8Array {
  const out = new Uint8Array(left.length + right.length);
  out.set(left);
  out.set(right, left.length);
  return out;
}

export function sha256Hex(bytes: Uint8Array): string {
  return Array.from(sha256(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function domainHash(domain: string, value: unknown): string {
  return sha256Hex(concat(encoder.encode(`${domain}\0`), encoder.encode(canonicalJson(value))));
}

export function stableSourceSetManifest(sourceSet: MimirShadowSourceSet): unknown {
  const sources = sourceSet.sources.map((source) => {
    const manifest = {
      sourceIndex: source.sourceIndex,
      family: source.family,
      descriptorId: source.descriptorId,
      descriptorHash: source.descriptorHash,
      adapterType: source.adapterType,
      programId: source.programId,
      sourceConfig: source.sourceConfig,
      sourceRing: source.sourceRing,
      pool: source.pool,
      baseMint: source.baseMint,
      quoteMint: source.quoteMint,
      baseVault: source.baseVault,
      quoteVault: source.quoteVault,
      direction: source.direction,
    };
    return source.adapterVersion === 1
      ? { ...manifest, adapterVersion: source.adapterVersion, token2022Mint: source.token2022Mint }
      : manifest;
  });
  return {
    schema: sourceSet.schema,
    mimirProgramId: sourceSet.mimirProgramId,
    programDataSha256: sourceSet.programDataSha256,
    feedConfig: sourceSet.feedConfig,
    registry: sourceSet.registry,
    sourcingPlan: sourceSet.sourcingPlan,
    baseMint: sourceSet.baseMint,
    quoteMint: sourceSet.quoteMint,
    direction: sourceSet.direction,
    requiredSourceCount: sourceSet.requiredSourceCount,
    sources,
  };
}

export function sourceSetIdFor(sourceSet: MimirShadowSourceSet): string {
  return domainHash("MIMIR_SHADOW_SOURCE_SET_V1", stableSourceSetManifest(sourceSet));
}

export function readPlanHashFor(sourceSetId: string, plan: Pick<MimirShadowReadPlan, "addresses" | "roles">): string {
  return domainHash("MIMIR_SHADOW_READ_PLAN_V1", {
    sourceSetId,
    addresses: plan.addresses,
    roles: plan.roles,
  });
}
