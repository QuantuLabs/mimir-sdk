import { PublicKey } from "./internal/public-key.js";
import { MIMIR_SHADOW_ENGINE_PROVENANCE } from "./provenance.js";
import { formatMimirShadowPrice } from "./format.js";
import {
  createMimirShadowSourceSet,
  snapshotInput,
  snapshotSourceSet,
  validateCalculationInput,
  MIMIR_SHADOW_CLOCK_ADDRESS,
} from "./internal/accounts.js";
import { computeCompositeShadowJson, computeShadowSnapshotJson } from "./internal/core.js";
import { observeExtractedSource } from "./internal/observe.js";
import { serializeCurrentSourceRing } from "./internal/ring.js";
import { classifyFailure, compositeNonLive, nonLive, validateCompositeCoreResultJson, validateCoreResultJson } from "./internal/result.js";
import type {
  MimirShadowAccountReader,
  MimirShadowCompositeResult,
  MimirShadowEngineProvenance,
  MimirShadowFeedCacheEntry,
  MimirShadowLiveResult,
  MimirShadowNonLiveStatus,
  MimirShadowResult,
  MimirShadowSourceSet,
  MimirShadowVerifiedCompositeDefinition,
} from "./types.js";

export type * from "./types.js";
export { MIMIR_SHADOW_ENGINE_PROVENANCE, createMimirShadowSourceSet, formatMimirShadowPrice };

export const MIMIR_SHADOW_REFRESH_INTERVAL_MS = 30_000 as const;
export const MIMIR_SHADOW_MAX_WALL_AGE_MS = 90_000 as const;
const MIMIR_SHADOW_MAX_CLOCK_SKEW_MS = 30_000;
export const MIMIR_SHADOW_Q64 = 1n << 64n;
const NATIVE_SOL_MINT = "So11111111111111111111111111111111111111112";
const U128_MAX = (1n << 128n) - 1n;

type CoreAccountInput = {
  role: string;
  pubkey: number[];
  owner: number[];
  lamports: number;
  executable: boolean;
  data: number[];
};

function coreAccount(role: string, address: string, owner: string, lamports: bigint, executable: boolean, data: Uint8Array): CoreAccountInput {
  return {
    role,
    pubkey: Array.from(new PublicKey(address).toBytes()),
    owner: Array.from(new PublicKey(owner).toBytes()),
    lamports: Number(lamports),
    executable,
    data: Array.from(data),
  };
}

function clockAgeReason(evaluatedAtUnixMs: number, clockUnixTimestamp: bigint): string | null {
  const clockAge = evaluatedAtUnixMs - Number(clockUnixTimestamp) * 1000;
  if (clockAge < -MIMIR_SHADOW_MAX_CLOCK_SKEW_MS) return "CLOCK_SKEW_EXCEEDED";
  if (clockAge > MIMIR_SHADOW_MAX_WALL_AGE_MS) return "CLOCK_AGE_EXCEEDED";
  return null;
}

function coreFailureStatus(errorCode: string | null): MimirShadowNonLiveStatus {
  if (errorCode == null) return "noncanonical-result";
  if (["INSUFFICIENT_SOURCE_COUNT", "CONFIDENCE_TOO_WIDE", "DISPERSION_TOO_WIDE", "INSUFFICIENT_VENUE_COUNT", "INSUFFICIENT_CORRELATION_GROUP_COUNT"].includes(errorCode)) return "quorum-unmet";
  if (/STALE|EXPIRED|SLOT_REGRESSION/.test(errorCode)) return "stale";
  if (errorCode === "ARITHMETIC_OVERFLOW") return "overflow";
  return "noncanonical-result";
}

export function calculateMimirShadowPrice(input: Readonly<{
  sourceSet: MimirShadowSourceSet;
  snapshot: import("./types.js").MimirShadowCoherentSnapshot;
  evaluatedAtUnixMs: number;
}>): MimirShadowResult {
  let admittedSet: MimirShadowSourceSet | null = null;
  try {
    const evaluatedAtUnixMs = input.evaluatedAtUnixMs;
    if (!Number.isSafeInteger(evaluatedAtUnixMs)) throw new Error("NONCANONICAL_EVALUATION_TIME");
    const copied = snapshotInput(input);
    admittedSet = copied.sourceSet;
    const validated = validateCalculationInput(copied.sourceSet, copied.snapshot);
    const wallAge = evaluatedAtUnixMs - validated.snapshot.context.readAtUnixMs;
    if (wallAge < 0) throw new Error("WALL_CLOCK_REGRESSION");
    if (wallAge > MIMIR_SHADOW_MAX_WALL_AGE_MS) {
      return nonLive({ status: "stale", reasonCode: "WALL_AGE_EXCEEDED", sourceSet: admittedSet, computedSlot: validated.controls.clockSlot, computedAtUnixMs: Number(validated.controls.clockUnixTimestamp) * 1000 });
    }
    const clockReason = clockAgeReason(evaluatedAtUnixMs, validated.controls.clockUnixTimestamp);
    if (clockReason != null) {
      return nonLive({ status: "stale", reasonCode: clockReason, sourceSet: admittedSet, computedSlot: validated.controls.clockSlot, computedAtUnixMs: Number(validated.controls.clockUnixTimestamp) * 1000 });
    }
    const observations = validated.sources.flatMap((source) => {
      try {
        const parts = observeExtractedSource({
          reads: validated.reads,
          source,
          baseDecimals: validated.controls.baseDecimals,
          quoteDecimals: validated.controls.quoteDecimals,
          clockSlot: Number(validated.controls.clockSlot),
          unixTimestamp: validated.controls.clockUnixTimestamp,
        });
        return parts == null ? [] : [{ source, parts }];
      } catch {
        return [];
      }
    }).sort((left, right) => {
      const confidence = left.parts.confidenceBps - right.parts.confidenceBps;
      if (confidence !== 0) return confidence;
      const spread = left.parts.spreadBps - right.parts.spreadBps;
      return spread !== 0 ? spread : left.source.sourceIndex - right.source.sourceIndex;
    });
    if (observations.length < validated.sourceSet.requiredSourceCount) {
      return nonLive({ status: "quorum-unmet", reasonCode: "LIVE_SOURCE_QUORUM_UNMET", sourceSet: admittedSet, observedSourceCount: observations.length, computedSlot: validated.controls.clockSlot, computedAtUnixMs: Number(validated.controls.clockUnixTimestamp) * 1000 });
    }
    const selected = observations.slice(0, validated.sourceSet.requiredSourceCount)
      .sort((left, right) => left.source.sourceIndex - right.source.sourceIndex);
    const expectedSourceMask = selected.reduce((mask, entry) => mask | (1n << BigInt(entry.source.sourceIndex)), 0n);
    const expectedEffectiveSourceCount = new Set(selected.map((entry) => entry.parts.cap.routeCorrelationGroup)).size;
    const coreAccounts: CoreAccountInput[] = [];
    for (const [role, address] of [["feed_config", validated.sourceSet.feedConfig], ["registry", validated.sourceSet.registry], ["sourcing_plan", validated.sourceSet.sourcingPlan]] as const) {
      const account = validated.accountsByAddress.get(address)!;
      coreAccounts.push(coreAccount(role, address, account.owner, account.lamports, account.executable, account.data));
    }
    for (const entry of selected) {
      const publicSource = validated.sourceSet.sources.find((source) => source.sourceIndex === entry.source.sourceIndex)!;
      const sourceConfig = validated.accountsByAddress.get(publicSource.sourceConfig)!;
      coreAccounts.push(coreAccount("source_config", publicSource.sourceConfig, sourceConfig.owner, sourceConfig.lamports, sourceConfig.executable, sourceConfig.data));
    }
    for (const entry of selected) {
      const publicSource = validated.sourceSet.sources.find((source) => source.sourceIndex === entry.source.sourceIndex)!;
      const ring = serializeCurrentSourceRing({ feedId: validated.controls.feedId, planData: validated.controls.planData, source: entry.source, parts: entry.parts, slot: validated.controls.clockSlot });
      coreAccounts.push(coreAccount("source_ring", publicSource.sourceRing, validated.sourceSet.mimirProgramId, 1n, false, ring));
    }
    const coreInput = {
      mimir_program_id: Array.from(new PublicKey(validated.sourceSet.mimirProgramId).toBytes()),
      clock: { slot: Number(validated.controls.clockSlot), unix_timestamp: Number(validated.controls.clockUnixTimestamp) },
      config: {
        twap_version: 0,
        max_twap_age_slots: 5,
        max_observation_age_slots: Math.max(1, validated.controls.maxSourceAgeSlots),
        current_observation_projection: true,
        expected_twap_revision: null,
        expected_prev_twap_revision: "0",
        expected_new_twap_revision: "1",
        expected_prev_snapshot_revision: "0",
        expected_snapshot_revision: "1",
      },
      accounts: coreAccounts,
    };
    const coreResult = validateCoreResultJson(computeShadowSnapshotJson(JSON.stringify(coreInput)), {
      sourceMask: expectedSourceMask,
      sourceCount: selected.length,
      effectiveSourceCount: expectedEffectiveSourceCount,
      computedSlot: validated.controls.clockSlot,
    });
    if (coreResult.status === "error") {
      const status = coreFailureStatus(coreResult.errorCode);
      return nonLive({ status, reasonCode: coreResult.errorCode, sourceSet: admittedSet, observedSourceCount: selected.length, computedSlot: validated.controls.clockSlot, computedAtUnixMs: Number(validated.controls.clockUnixTimestamp) * 1000 });
    }
    const result: MimirShadowLiveResult = {
      status: "live", freshness: "fresh",
      baseMint: validated.sourceSet.baseMint, quoteMint: validated.sourceSet.quoteMint,
      sourceSetId: validated.sourceSet.sourceSetId, mimirProgramId: validated.sourceSet.mimirProgramId,
      programDataSha256: validated.sourceSet.programDataSha256, direction: "quote-per-base",
      priceX64: coreResult.priceX64, priceMantissa: coreResult.priceMantissa, priceExponent: coreResult.priceExponent,
      confidenceBps: coreResult.confidenceBps, dispersionBps: coreResult.dispersionBps,
      maxRecommendedNotional: coreResult.maxRecommendedNotional, manipulationCostFloor: coreResult.manipulationCostFloor,
      sourceMask: coreResult.sourceMask, sourceCount: coreResult.sourceCount, requiredSourceCount: validated.sourceSet.requiredSourceCount,
      computedSlot: coreResult.computedSlot, computedAtUnixMs: Number(validated.controls.clockUnixTimestamp) * 1000,
      readAtUnixMs: validated.snapshot.context.readAtUnixMs, oldestSourceActivitySlot: coreResult.oldestSourceActivitySlot, validUntilSlot: coreResult.validUntilSlot,
      provenance: MIMIR_SHADOW_ENGINE_PROVENANCE, nextReadPlan: validated.sourceSet.readPlan,
    };
    return result;
  } catch (error) {
    return nonLive({ status: classifyFailure(error), reasonCode: error instanceof Error ? error.message : "UNKNOWN_FAILURE", sourceSet: admittedSet });
  }
}

function canonicalKey(value: unknown): PublicKey {
  if (typeof value !== "string") throw new Error("INVALID_COMPOSITE_DEFINITION");
  const key = new PublicKey(value);
  if (key.toBase58() !== value) throw new Error("INVALID_COMPOSITE_DEFINITION");
  return key;
}

function compareBytes(left: Uint8Array, right: Uint8Array): number {
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return left[index]! - right[index]!;
  }
  return 0;
}

function validateCompositeDefinition(value: MimirShadowVerifiedCompositeDefinition): void {
  if (value == null || typeof value !== "object" || value.schema !== "mimir-shadow-verified-composite-v1" || value.configVersion !== 1 || value.verificationStatus !== "verified" || typeof value.displayName !== "string" || value.displayName.length === 0) {
    throw new Error("UNVERIFIED_COMPOSITE_DISPLAY_NAME");
  }
  const identity = canonicalKey(value.identityAsset).toBytes();
  if (identity.every((byte) => byte === 0)) throw new Error("UNVERIFIED_COMPOSITE_DISPLAY_NAME");
  canonicalKey(value.compositeFeedId); canonicalKey(value.compositeConfig); canonicalKey(value.quoteMint);
  if (typeof value.verifiedAtSlot !== "bigint" || value.verifiedAtSlot < 0n || value.verifiedAtSlot > ((1n << 64n) - 1n) || !Number.isInteger(value.priceExponent) || value.priceExponent < -2_147_483_648 || value.priceExponent > 2_147_483_647 || !Array.isArray(value.components) || value.components.length < 1 || value.components.length > 5) throw new Error("INVALID_COMPOSITE_DEFINITION");
  for (const field of ["maxSnapshotAgeSlots", "maxComponentSnapshotAgeSlots"] as const) {
    if (!Number.isInteger(value[field]) || value[field] < 1 || value[field] > 65_535) throw new Error("INVALID_COMPOSITE_DEFINITION");
  }
  for (const field of ["maxComponentConfidenceBps", "maxComponentDispersionBps"] as const) {
    if (!Number.isInteger(value[field]) || value[field] < 0 || value[field] > 10_000) throw new Error("INVALID_COMPOSITE_DEFINITION");
  }
  if (value.solConversionSourceConfig != null) canonicalKey(value.solConversionSourceConfig);
  const sourceConfigs = new Set<string>();
  let priorFeed: Uint8Array | null = null;
  for (const component of value.components) {
    if (component == null || typeof component !== "object" || typeof component.quantityX64 !== "bigint" || component.quantityX64 <= 0n || component.quantityX64 > U128_MAX) throw new Error("INVALID_COMPOSITE_DEFINITION");
    const feed = canonicalKey(component.feedId).toBytes();
    canonicalKey(component.sourceConfig);
    if (priorFeed != null && compareBytes(priorFeed, feed) >= 0) throw new Error("INVALID_COMPOSITE_DEFINITION");
    if (sourceConfigs.has(component.sourceConfig)) throw new Error("INVALID_COMPOSITE_DEFINITION");
    sourceConfigs.add(component.sourceConfig); priorFeed = feed;
  }
}

function compositeCoreFailureStatus(errorCode: string): MimirShadowNonLiveStatus {
  if (errorCode === "ARITHMETIC_OVERFLOW") return "overflow";
  if (/STALE|EXPIRED|SLOT_REGRESSION/.test(errorCode)) return "stale";
  return "noncanonical-result";
}

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index]);
}

export function calculateMimirShadowCompositePrice(input: Readonly<{
  composite: MimirShadowVerifiedCompositeDefinition;
  feeds: readonly MimirShadowFeedCacheEntry[];
  evaluatedAtUnixMs: number;
}>): MimirShadowCompositeResult {
  let admitted: MimirShadowVerifiedCompositeDefinition | null = null;
  let observedComponentCount = 0;
  try {
    if (!Number.isSafeInteger(input.evaluatedAtUnixMs)) throw new Error("NONCANONICAL_EVALUATION_TIME");
    validateCompositeDefinition(input.composite);
    admitted = input.composite;
    const componentRows: Array<{
      definition: MimirShadowVerifiedCompositeDefinition["components"][number];
      entry: MimirShadowFeedCacheEntry;
      validated: ReturnType<typeof validateCalculationInput>;
      source: ReturnType<typeof validateCalculationInput>["sources"][number];
      parts: NonNullable<ReturnType<typeof observeExtractedSource>>;
      usesSolConversion: boolean;
    }> = [];

    for (let index = 0; index < admitted.components.length; index += 1) {
      const definition = admitted.components[index]!;
      const candidates = input.feeds.filter((entry) => entry.sourceSet.sources.some((source) => source.sourceConfig === definition.sourceConfig));
      if (candidates.length === 0) return compositeNonLive({ status: "quorum-unmet", reasonCode: `COMPOSITE_COMPONENT_UNAVAILABLE:${index}`, composite: admitted, observedComponentCount });
      if (candidates.length !== 1) throw new Error("INVALID_COMPOSITE_DEFINITION");
      try {
        const entry = snapshotInput(candidates[0]!);
        const validated = validateCalculationInput(entry.sourceSet, entry.snapshot);
        if (new PublicKey(validated.controls.feedId).toBase58() !== definition.feedId) throw new Error("INVALID_COMPOSITE_DEFINITION");
        const sources = validated.sources.filter((source) => source.sourceConfig === definition.sourceConfig);
        if (sources.length !== 1) throw new Error("INVALID_COMPOSITE_DEFINITION");
        const source = sources[0]!;
        if (source.quoteMint !== admitted.quoteMint && source.quoteMint !== NATIVE_SOL_MINT) return compositeNonLive({ status: "orientation-mismatch", reasonCode: "COMPOSITE_SOL_CONVERSION_MISMATCH", composite: admitted, observedComponentCount });
        const wallAge = input.evaluatedAtUnixMs - validated.snapshot.context.readAtUnixMs;
        if (wallAge < 0) return compositeNonLive({ status: "stale", reasonCode: "WALL_CLOCK_REGRESSION", composite: admitted, observedComponentCount, computedSlot: validated.controls.clockSlot, computedAtUnixMs: Number(validated.controls.clockUnixTimestamp) * 1000 });
        if (wallAge > MIMIR_SHADOW_MAX_WALL_AGE_MS) return compositeNonLive({ status: "stale", reasonCode: "WALL_AGE_EXCEEDED", composite: admitted, observedComponentCount, computedSlot: validated.controls.clockSlot, computedAtUnixMs: Number(validated.controls.clockUnixTimestamp) * 1000 });
        const clockReason = clockAgeReason(input.evaluatedAtUnixMs, validated.controls.clockUnixTimestamp);
        if (clockReason != null) return compositeNonLive({ status: "stale", reasonCode: clockReason, composite: admitted, observedComponentCount, computedSlot: validated.controls.clockSlot, computedAtUnixMs: Number(validated.controls.clockUnixTimestamp) * 1000 });
        const parts = observeExtractedSource({ reads: validated.reads, source, baseDecimals: validated.controls.baseDecimals, quoteDecimals: validated.controls.quoteDecimals, clockSlot: Number(validated.controls.clockSlot), unixTimestamp: validated.controls.clockUnixTimestamp });
        if (parts == null) return compositeNonLive({ status: "quorum-unmet", reasonCode: `COMPOSITE_COMPONENT_UNAVAILABLE:${index}`, composite: admitted, observedComponentCount, computedSlot: validated.controls.clockSlot, computedAtUnixMs: Number(validated.controls.clockUnixTimestamp) * 1000 });
        componentRows.push({ definition, entry, validated, source, parts, usesSolConversion: source.quoteMint !== admitted.quoteMint && source.quoteMint === NATIVE_SOL_MINT });
        observedComponentCount += 1;
      } catch (error) {
        const reason = error instanceof Error ? error.message : "UNKNOWN_FAILURE";
        if (reason === "INVALID_COMPOSITE_DEFINITION") throw error;
        return compositeNonLive({ status: classifyFailure(error), reasonCode: `COMPOSITE_COMPONENT_${index}:${reason}`, composite: admitted, observedComponentCount });
      }
    }

    const first = componentRows[0]!.validated;
    const firstClock = first.accountsByAddress.get(MIMIR_SHADOW_CLOCK_ADDRESS)!.data;
    for (const row of componentRows.slice(1)) {
      const value = row.validated;
      const clock = value.accountsByAddress.get(MIMIR_SHADOW_CLOCK_ADDRESS)!.data;
      if (value.snapshot.context.slot !== first.snapshot.context.slot || value.controls.clockUnixTimestamp !== first.controls.clockUnixTimestamp || value.sourceSet.mimirProgramId !== first.sourceSet.mimirProgramId || value.sourceSet.programDataSha256 !== first.sourceSet.programDataSha256 || !bytesEqual(clock, firstClock)) return compositeNonLive({ status: "stale", reasonCode: "COMPOSITE_COHORT_MISMATCH", composite: admitted, observedComponentCount, computedSlot: first.controls.clockSlot, computedAtUnixMs: Number(first.controls.clockUnixTimestamp) * 1000 });
    }
    if (admitted.verifiedAtSlot > first.controls.clockSlot) return compositeNonLive({ status: "stale", reasonCode: "COMPOSITE_COHORT_MISMATCH", composite: admitted, observedComponentCount, computedSlot: first.controls.clockSlot, computedAtUnixMs: Number(first.controls.clockUnixTimestamp) * 1000 });
    const expectedConfig = PublicKey.findProgramAddressSync([new TextEncoder().encode("composite_feed_config"), canonicalKey(admitted.compositeFeedId).toBytes()], canonicalKey(first.sourceSet.mimirProgramId))[0].toBase58();
    if (expectedConfig !== admitted.compositeConfig) throw new Error("INVALID_COMPOSITE_DEFINITION");

    const needsConversion = componentRows.some((row) => row.usesSolConversion);
    if (needsConversion !== (admitted.solConversionSourceConfig != null)) return compositeNonLive({ status: "orientation-mismatch", reasonCode: "COMPOSITE_SOL_CONVERSION_MISMATCH", composite: admitted, observedComponentCount, computedSlot: first.controls.clockSlot, computedAtUnixMs: Number(first.controls.clockUnixTimestamp) * 1000 });
    let conversion: MimirShadowLiveResult | null = null;
    let conversionValidated: ReturnType<typeof validateCalculationInput> | null = null;
    if (needsConversion) {
      const candidates = input.feeds.filter((entry) => entry.sourceSet.sources.some((source) => source.sourceConfig === admitted!.solConversionSourceConfig));
      if (candidates.length !== 1) return compositeNonLive({ status: "orientation-mismatch", reasonCode: "COMPOSITE_SOL_CONVERSION_MISMATCH", composite: admitted, observedComponentCount, computedSlot: first.controls.clockSlot, computedAtUnixMs: Number(first.controls.clockUnixTimestamp) * 1000 });
      const entry = snapshotInput(candidates[0]!);
      try { conversionValidated = validateCalculationInput(entry.sourceSet, entry.snapshot); } catch { return compositeNonLive({ status: "orientation-mismatch", reasonCode: "COMPOSITE_SOL_CONVERSION_MISMATCH", composite: admitted, observedComponentCount }); }
      const clock = conversionValidated.accountsByAddress.get(MIMIR_SHADOW_CLOCK_ADDRESS)!.data;
      if (conversionValidated.sourceSet.baseMint !== NATIVE_SOL_MINT || conversionValidated.sourceSet.quoteMint !== admitted.quoteMint || conversionValidated.snapshot.context.slot !== first.snapshot.context.slot || conversionValidated.controls.clockUnixTimestamp !== first.controls.clockUnixTimestamp || conversionValidated.sourceSet.mimirProgramId !== first.sourceSet.mimirProgramId || conversionValidated.sourceSet.programDataSha256 !== first.sourceSet.programDataSha256 || !bytesEqual(clock, firstClock)) return compositeNonLive({ status: "stale", reasonCode: "COMPOSITE_COHORT_MISMATCH", composite: admitted, observedComponentCount, computedSlot: first.controls.clockSlot, computedAtUnixMs: Number(first.controls.clockUnixTimestamp) * 1000 });
      const result = calculateMimirShadowPrice({ sourceSet: entry.sourceSet, snapshot: entry.snapshot, evaluatedAtUnixMs: input.evaluatedAtUnixMs });
      if (result.status !== "live") return compositeNonLive({ status: result.status, reasonCode: `COMPOSITE_SOL_CONVERSION:${result.reasonCode}`, composite: admitted, observedComponentCount, computedSlot: result.computedSlot, computedAtUnixMs: result.computedAtUnixMs, freshness: result.freshness });
      conversion = result;
    }

    const coreComponents = componentRows.map((row) => ({
      price_x64: row.parts.priceX64.toString(), quantity_x64: row.definition.quantityX64.toString(),
      confidence_bps: row.parts.confidenceBps, spread_bps: row.parts.spreadBps,
      capacity: row.parts.cap.capitalRequiredFloorNative.toString(), cost: row.parts.cap.economicLossFloorNative.toString(),
      snapshot_slot: first.controls.clockSlot.toString(), activity_slot: first.controls.clockSlot.toString(), uses_sol_conversion: row.usesSolConversion,
    }));
    const raw = computeCompositeShadowJson(JSON.stringify({
      components: coreComponents,
      conversion: conversion == null ? null : {
        price_x64: conversion.priceX64.toString(), confidence_bps: conversion.confidenceBps, spread_bps: conversion.dispersionBps,
        snapshot_slot: conversion.computedSlot.toString(), activity_slot: conversion.oldestSourceActivitySlot.toString(), valid_until_slot: conversion.validUntilSlot.toString(),
        capacity: conversion.maxRecommendedNotional.toString(), cost: conversion.manipulationCostFloor.toString(),
      },
      policy: {
        price_exponent: admitted.priceExponent, clock_slot: first.controls.clockSlot.toString(), max_snapshot_age_slots: admitted.maxSnapshotAgeSlots,
        max_component_snapshot_age_slots: admitted.maxComponentSnapshotAgeSlots, max_component_confidence_bps: admitted.maxComponentConfidenceBps,
        max_component_dispersion_bps: admitted.maxComponentDispersionBps,
      },
    }));
    const coreResult = validateCompositeCoreResultJson(raw, { componentCount: componentRows.length, clockSlot: first.controls.clockSlot, components: coreComponents.map((value) => ({ snapshotSlot: BigInt(value.snapshot_slot), activitySlot: BigInt(value.activity_slot), usesSolConversion: value.uses_sol_conversion })) });
    if (coreResult.status === "error") return compositeNonLive({ status: compositeCoreFailureStatus(coreResult.errorCode), reasonCode: coreResult.errorCode, composite: admitted, observedComponentCount, computedSlot: first.controls.clockSlot, computedAtUnixMs: Number(first.controls.clockUnixTimestamp) * 1000 });
    return {
      status: "live", freshness: "fresh", kind: "composite", projectionMode: "current-source",
      compositeFeedId: admitted.compositeFeedId, compositeConfig: admitted.compositeConfig, identityAsset: admitted.identityAsset, displayName: admitted.displayName,
      quoteMint: admitted.quoteMint, direction: "quote-per-composite-unit", priceX64: coreResult.priceX64, priceMantissa: coreResult.priceMantissa,
      priceExponent: admitted.priceExponent, priceLowerX64: coreResult.priceLowerX64, priceUpperX64: coreResult.priceUpperX64,
      confidenceBps: coreResult.confidenceBps, dispersionBps: coreResult.dispersionBps, maxRecommendedNotional: coreResult.maxRecommendedNotional,
      manipulationCostFloor: coreResult.manipulationCostFloor, componentCount: coreResult.componentCount,
      components: coreResult.components.map((value, index) => ({ feedId: componentRows[index]!.definition.feedId, sourceConfig: componentRows[index]!.definition.sourceConfig, quantityX64: componentRows[index]!.definition.quantityX64, sourceQuoteMint: componentRows[index]!.source.quoteMint, usedSolConversion: value.usesSolConversion, priceX64: value.priceX64, contributionX64: value.contributionX64, snapshotSlot: value.snapshotSlot })),
      computedSlot: first.controls.clockSlot, computedAtUnixMs: Number(first.controls.clockUnixTimestamp) * 1000,
      readAtUnixMs: Math.min(...componentRows.map((row) => row.validated.snapshot.context.readAtUnixMs), ...(conversionValidated == null ? [] : [conversionValidated.snapshot.context.readAtUnixMs])),
      oldestComponentSnapshotSlot: coreResult.oldestSnapshotSlot, oldestComponentActivitySlot: coreResult.oldestActivitySlot,
      validUntilSlot: coreResult.validUntilSlot, provenance: MIMIR_SHADOW_ENGINE_PROVENANCE,
    };
  } catch (error) {
    const reasonCode = error instanceof Error ? error.message : "UNKNOWN_FAILURE";
    return compositeNonLive({ status: classifyFailure(error), reasonCode, composite: admitted, observedComponentCount });
  }
}

export async function readMimirShadowPriceOnce(input: Readonly<{
  sourceSet: MimirShadowSourceSet;
  reader: MimirShadowAccountReader;
  minContextSlot?: bigint;
  evaluatedAtUnixMs?: number;
  signal?: AbortSignal;
}>): Promise<MimirShadowResult> {
  let sourceSet: MimirShadowSourceSet | null = null;
  try {
    sourceSet = snapshotSourceSet(input.sourceSet);
    const addresses = Object.freeze(Array.from(sourceSet.readPlan.addresses));
    const snapshot = await input.reader.readCoherent({
      addresses,
      commitment: "finalized",
      ...(input.minContextSlot == null ? {} : { minContextSlot: input.minContextSlot }),
      ...(input.signal == null ? {} : { signal: input.signal }),
    });
    return calculateMimirShadowPrice({
      sourceSet,
      snapshot,
      evaluatedAtUnixMs: input.evaluatedAtUnixMs ?? Date.now(),
    });
  } catch {
    return nonLive({ status: "rpc-unavailable", reasonCode: "COHERENT_READER_UNAVAILABLE", sourceSet });
  }
}

const _publicSurfaceTypeCheck: MimirShadowEngineProvenance = MIMIR_SHADOW_ENGINE_PROVENANCE;
void _publicSurfaceTypeCheck;
