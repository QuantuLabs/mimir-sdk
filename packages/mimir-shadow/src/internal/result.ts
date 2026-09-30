import { MIMIR_SHADOW_ENGINE_PROVENANCE } from "../provenance.js";
import type {
  MimirShadowCompositeNonLiveResult,
  MimirShadowNonLiveResult,
  MimirShadowNonLiveStatus,
  MimirShadowSourceSet,
  MimirShadowVerifiedCompositeDefinition,
} from "../types.js";

const U128_MAX = (1n << 128n) - 1n;
const ENVELOPE_KEYS = ["status", "error_code", "snapshot"] as const;
const SNAPSHOT_WIRE_KEYS = [
  "price_mantissa", "price_x64", "price_exponent", "confidence_bps", "dispersion_bps",
  "source_mask", "source_count", "venue_count", "correlation_group_count", "observed_slot",
  "valid_until_slot", "oldest_source_activity_slot", "twap_short_end_slot", "twap_medium_end_slot",
  "twap_long_end_slot", "twap_revision", "snapshot_revision", "routeability_status", "risk_tier",
  "freshness_profile", "quote_status", "max_recommended_notional", "manipulation_cost_floor",
  "cap_model_version", "cap_model_flags", "econ_loss_band_bps", "attacker_set_weight_bps",
  "attacker_set_source_count", "effective_source_count", "cap_model_safety_factor_bps",
  "attacker_source_mask", "attacker_set_econ_loss_floor_native",
  "attacker_set_capital_required_floor_native", "anchor_provider", "anchor_status",
] as const;
const SNAPSHOT_KEYS = [...SNAPSHOT_WIRE_KEYS].sort();
const COMPOSITE_ENVELOPE_KEYS = ["status", "error_code", "composite"] as const;
const COMPOSITE_WIRE_KEYS = [
  "price_mantissa", "price_x64", "price_lower_x64", "price_upper_x64", "confidence_bps",
  "dispersion_bps", "max_recommended_notional", "manipulation_cost_floor", "oldest_snapshot_slot",
  "oldest_activity_slot", "valid_until_slot", "component_count", "components",
] as const;
const COMPOSITE_COMPONENT_KEYS = [
  "price_x64", "price_lower_x64", "price_upper_x64", "contribution_x64",
  "lower_contribution_x64", "upper_contribution_x64", "confidence_bps", "spread_bps",
  "capacity", "cost", "snapshot_slot", "activity_slot", "uses_sol_conversion",
] as const;

export interface CoreResultExpectations {
  readonly sourceMask: bigint;
  readonly sourceCount: number;
  readonly effectiveSourceCount: number;
  readonly computedSlot: bigint;
}

export type ValidatedCoreResult =
  | Readonly<{ status: "error"; errorCode: string }>
  | Readonly<{
      status: "ok";
      priceX64: bigint;
      priceMantissa: bigint;
      priceExponent: number;
      confidenceBps: number;
      dispersionBps: number;
      maxRecommendedNotional: bigint;
      manipulationCostFloor: bigint;
      sourceMask: bigint;
      sourceCount: number;
      computedSlot: bigint;
      validUntilSlot: bigint;
      oldestSourceActivitySlot: bigint;
    }>;

function exactKeys(value: Record<string, unknown>, expected: readonly string[], reason: string): void {
  const actual = Object.keys(value);
  if (actual.length !== expected.length || expected.some((key, index) => actual[index] !== key)) throw new Error(reason);
}

function decimal(value: unknown, bits: 64 | 128, positive = false): bigint {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]*)$/.test(value)) throw new Error("NONCANONICAL_CORE_DECIMAL");
  const parsed = BigInt(value);
  if ((positive && parsed === 0n) || parsed >= (1n << BigInt(bits))) throw new Error("NONCANONICAL_CORE_DECIMAL");
  return parsed;
}

function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) throw new Error("NONCANONICAL_CORE_INTEGER");
  return value;
}

function population(value: bigint): number {
  let count = 0;
  for (let remaining = value; remaining !== 0n; remaining >>= 1n) count += Number(remaining & 1n);
  return count;
}

export function validateCoreResultJson(rawJson: string, expected: CoreResultExpectations): ValidatedCoreResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error("NONCANONICAL_CORE_JSON");
  }
  if (JSON.stringify(parsed) !== rawJson) throw new Error("NONCANONICAL_CORE_JSON");
  if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("NONCANONICAL_CORE_ENVELOPE");
  const envelope = parsed as Record<string, unknown>;
  exactKeys(envelope, ENVELOPE_KEYS, "NONCANONICAL_CORE_ENVELOPE");

  if (envelope.status === "error") {
    if (typeof envelope.error_code !== "string" || envelope.error_code.length === 0 || envelope.snapshot !== null) throw new Error("NONCANONICAL_CORE_ERROR");
    return { status: "error", errorCode: envelope.error_code };
  }
  if (envelope.status !== "ok" || envelope.error_code !== null || envelope.snapshot == null || typeof envelope.snapshot !== "object" || Array.isArray(envelope.snapshot)) throw new Error("NONCANONICAL_CORE_SNAPSHOT");
  const snapshot = envelope.snapshot as Record<string, unknown>;
  const sorted = Object.keys(snapshot).sort();
  if (sorted.length !== SNAPSHOT_KEYS.length || SNAPSHOT_KEYS.some((key, index) => sorted[index] !== key)) throw new Error("NONCANONICAL_CORE_FIELDS");
  exactKeys(snapshot, SNAPSHOT_WIRE_KEYS, "NONCANONICAL_CORE_FIELD_ORDER");

  const priceMantissa = decimal(snapshot.price_mantissa, 128, true);
  const priceX64 = decimal(snapshot.price_x64, 128, true);
  const priceExponent = integer(snapshot.price_exponent, -128, 127);
  const confidenceBps = integer(snapshot.confidence_bps, 0, 10_000);
  const dispersionBps = integer(snapshot.dispersion_bps, 0, 10_000);
  const sourceMask = decimal(snapshot.source_mask, 64, true);
  const sourceCount = integer(snapshot.source_count, 1, 5);
  integer(snapshot.venue_count, 1, sourceCount);
  integer(snapshot.correlation_group_count, 1, sourceCount);
  const computedSlot = decimal(snapshot.observed_slot, 64);
  const validUntilSlot = decimal(snapshot.valid_until_slot, 64);
  const oldestSourceActivitySlot = decimal(snapshot.oldest_source_activity_slot, 64);
  decimal(snapshot.twap_short_end_slot, 64);
  decimal(snapshot.twap_medium_end_slot, 64);
  decimal(snapshot.twap_long_end_slot, 64);
  decimal(snapshot.twap_revision, 64);
  decimal(snapshot.snapshot_revision, 64);
  integer(snapshot.routeability_status, 0, 255);
  const riskTier = integer(snapshot.risk_tier, 1, 3);
  integer(snapshot.freshness_profile, 0, 255);
  integer(snapshot.quote_status, 0, 255);
  const maxRecommendedNotional = decimal(snapshot.max_recommended_notional, 128, true);
  const manipulationCostFloor = decimal(snapshot.manipulation_cost_floor, 128, true);
  const capModelVersion = integer(snapshot.cap_model_version, 0, 65_535);
  const capModelFlags = integer(snapshot.cap_model_flags, 0, 65_535);
  const econLossBandBps = integer(snapshot.econ_loss_band_bps, 0, 65_535);
  const attackerWeightBps = integer(snapshot.attacker_set_weight_bps, 5_000, 10_000);
  const attackerCount = integer(snapshot.attacker_set_source_count, 1, 5);
  const effectiveCount = integer(snapshot.effective_source_count, 1, 5);
  const safetyFactorBps = integer(snapshot.cap_model_safety_factor_bps, 0, 65_535);
  const attackerMask = decimal(snapshot.attacker_source_mask, 64, true);
  const econLossFloor = decimal(snapshot.attacker_set_econ_loss_floor_native, 128, true);
  const capitalFloor = decimal(snapshot.attacker_set_capital_required_floor_native, 128, true);
  integer(snapshot.anchor_provider, 0, 255);
  integer(snapshot.anchor_status, 0, 255);

  if (sourceMask !== expected.sourceMask || population(sourceMask) !== sourceCount || sourceCount !== expected.sourceCount) throw new Error("NONCANONICAL_CORE_SOURCE_RELATION");
  if (computedSlot !== expected.computedSlot || oldestSourceActivitySlot > computedSlot || validUntilSlot < computedSlot) throw new Error("NONCANONICAL_CORE_SLOT_RELATION");
  if (effectiveCount !== expected.effectiveSourceCount || effectiveCount > sourceCount) throw new Error("NONCANONICAL_CORE_EFFECTIVE_RELATION");
  if ((attackerMask & ~sourceMask) !== 0n || population(attackerMask) !== attackerCount || attackerCount > effectiveCount) throw new Error("NONCANONICAL_CORE_ATTACKER_RELATION");
  if ((attackerWeightBps === 10_000) !== (attackerCount === effectiveCount)) throw new Error("NONCANONICAL_CORE_WEIGHT_RELATION");
  if (capModelVersion !== 2 || capModelFlags !== 0 || econLossBandBps !== 50) throw new Error("NONCANONICAL_CORE_CAP_MODEL");
  const expectedSafety = riskTier === 1 ? 10 : riskTier === 2 ? 8 : 6;
  if (safetyFactorBps !== expectedSafety) throw new Error("NONCANONICAL_CORE_SAFETY_RELATION");
  if (manipulationCostFloor !== econLossFloor || econLossFloor > capitalFloor) throw new Error("NONCANONICAL_CORE_FLOOR_RELATION");
  const product = capitalFloor * 10_000n;
  if (product > U128_MAX || maxRecommendedNotional !== (product / 50n) / BigInt(safetyFactorBps)) throw new Error("NONCANONICAL_CORE_CAP_FORMULA");

  return { status: "ok", priceX64, priceMantissa, priceExponent, confidenceBps, dispersionBps, maxRecommendedNotional, manipulationCostFloor, sourceMask, sourceCount, computedSlot, validUntilSlot, oldestSourceActivitySlot };
}

export type ValidatedCompositeCoreResult =
  | Readonly<{ status: "error"; errorCode: string }>
  | Readonly<{
      status: "ok";
      priceMantissa: bigint;
      priceX64: bigint;
      priceLowerX64: bigint;
      priceUpperX64: bigint;
      confidenceBps: number;
      dispersionBps: number;
      maxRecommendedNotional: bigint;
      manipulationCostFloor: bigint;
      oldestSnapshotSlot: bigint;
      oldestActivitySlot: bigint;
      validUntilSlot: bigint;
      componentCount: 1 | 2 | 3 | 4 | 5;
      components: readonly Readonly<{
        priceX64: bigint;
        contributionX64: bigint;
        snapshotSlot: bigint;
        activitySlot: bigint;
        usesSolConversion: boolean;
      }>[];
    }>;

export function validateCompositeCoreResultJson(rawJson: string, expected: Readonly<{
  componentCount: number;
  clockSlot: bigint;
  components: readonly Readonly<{ snapshotSlot: bigint; activitySlot: bigint; usesSolConversion: boolean }>[];
}>): ValidatedCompositeCoreResult {
  let parsed: unknown;
  try { parsed = JSON.parse(rawJson); } catch { throw new Error("NONCANONICAL_CORE_JSON"); }
  if (JSON.stringify(parsed) !== rawJson || parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("NONCANONICAL_CORE_JSON");
  const envelope = parsed as Record<string, unknown>;
  exactKeys(envelope, COMPOSITE_ENVELOPE_KEYS, "NONCANONICAL_COMPOSITE_ENVELOPE");
  if (envelope.status === "error") {
    if (typeof envelope.error_code !== "string" || envelope.error_code.length === 0 || envelope.composite !== null) throw new Error("NONCANONICAL_COMPOSITE_ERROR");
    return { status: "error", errorCode: envelope.error_code };
  }
  if (envelope.status !== "ok" || envelope.error_code !== null || envelope.composite == null || typeof envelope.composite !== "object" || Array.isArray(envelope.composite)) throw new Error("NONCANONICAL_COMPOSITE_RESULT");
  const composite = envelope.composite as Record<string, unknown>;
  exactKeys(composite, COMPOSITE_WIRE_KEYS, "NONCANONICAL_COMPOSITE_FIELDS");
  const priceMantissa = decimal(composite.price_mantissa, 64, true);
  const priceX64 = decimal(composite.price_x64, 128, true);
  const priceLowerX64 = decimal(composite.price_lower_x64, 128, true);
  const priceUpperX64 = decimal(composite.price_upper_x64, 128, true);
  const confidenceBps = integer(composite.confidence_bps, 0, 10_000);
  const dispersionBps = integer(composite.dispersion_bps, 0, 10_000);
  const maxRecommendedNotional = decimal(composite.max_recommended_notional, 128, true);
  const manipulationCostFloor = decimal(composite.manipulation_cost_floor, 128, true);
  const oldestSnapshotSlot = decimal(composite.oldest_snapshot_slot, 64, true);
  const oldestActivitySlot = decimal(composite.oldest_activity_slot, 64);
  const validUntilSlot = decimal(composite.valid_until_slot, 64);
  const componentCount = integer(composite.component_count, 1, 5) as 1 | 2 | 3 | 4 | 5;
  if (componentCount !== expected.componentCount || !Array.isArray(composite.components) || composite.components.length !== componentCount || expected.components.length !== componentCount) throw new Error("NONCANONICAL_COMPOSITE_COMPONENT_COUNT");
  const components = composite.components.map((raw, index) => {
    if (raw == null || typeof raw !== "object" || Array.isArray(raw)) throw new Error("NONCANONICAL_COMPOSITE_COMPONENT");
    const value = raw as Record<string, unknown>;
    exactKeys(value, COMPOSITE_COMPONENT_KEYS, "NONCANONICAL_COMPOSITE_COMPONENT_FIELDS");
    const componentPrice = decimal(value.price_x64, 128, true);
    const lower = decimal(value.price_lower_x64, 128, true);
    const upper = decimal(value.price_upper_x64, 128, true);
    const contributionX64 = decimal(value.contribution_x64, 128, true);
    const lowerContribution = decimal(value.lower_contribution_x64, 128, true);
    const upperContribution = decimal(value.upper_contribution_x64, 128, true);
    integer(value.confidence_bps, 0, 10_000); integer(value.spread_bps, 0, 10_000);
    decimal(value.capacity, 128, true); decimal(value.cost, 128, true);
    const snapshotSlot = decimal(value.snapshot_slot, 64, true);
    const activitySlot = decimal(value.activity_slot, 64);
    if (typeof value.uses_sol_conversion !== "boolean") throw new Error("NONCANONICAL_COMPOSITE_COMPONENT");
    const expectedComponent = expected.components[index]!;
    if (snapshotSlot !== expectedComponent.snapshotSlot || activitySlot !== expectedComponent.activitySlot || value.uses_sol_conversion !== expectedComponent.usesSolConversion || lower > componentPrice || componentPrice > upper || lowerContribution > contributionX64 || contributionX64 > upperContribution) throw new Error("NONCANONICAL_COMPOSITE_COMPONENT_RELATION");
    return { priceX64: componentPrice, contributionX64, snapshotSlot, activitySlot, usesSolConversion: value.uses_sol_conversion };
  });
  if (priceLowerX64 > priceX64 || priceX64 > priceUpperX64 || oldestSnapshotSlot > expected.clockSlot || oldestActivitySlot > expected.clockSlot || validUntilSlot < expected.clockSlot) throw new Error("NONCANONICAL_COMPOSITE_RELATION");
  return { status: "ok", priceMantissa, priceX64, priceLowerX64, priceUpperX64, confidenceBps, dispersionBps, maxRecommendedNotional, manipulationCostFloor, oldestSnapshotSlot, oldestActivitySlot, validUntilSlot, componentCount, components };
}

export function nonLive(args: {
  status: MimirShadowNonLiveStatus;
  reasonCode: string;
  sourceSet?: MimirShadowSourceSet | null;
  observedSourceCount?: number;
  computedSlot?: bigint | null;
  computedAtUnixMs?: number | null;
  freshness?: "stale" | "unknown";
}): MimirShadowNonLiveResult {
  const sourceSet = args.sourceSet ?? null;
  return {
    status: args.status,
    freshness: args.freshness ?? (args.status === "stale" ? "stale" : "unknown"),
    reasonCode: args.reasonCode,
    baseMint: sourceSet?.baseMint ?? null,
    quoteMint: sourceSet?.quoteMint ?? null,
    sourceSetId: sourceSet?.sourceSetId ?? null,
    mimirProgramId: sourceSet?.mimirProgramId ?? null,
    programDataSha256: sourceSet?.programDataSha256 ?? null,
    direction: sourceSet?.direction ?? null,
    observedSourceCount: args.observedSourceCount ?? 0,
    requiredSourceCount: sourceSet?.requiredSourceCount ?? null,
    computedSlot: args.computedSlot ?? null,
    computedAtUnixMs: args.computedAtUnixMs ?? null,
    provenance: MIMIR_SHADOW_ENGINE_PROVENANCE,
  };
}

export function classifyFailure(error: unknown): MimirShadowNonLiveStatus {
  const message = error instanceof Error ? error.message : String(error);
  if (/overflow|ArithmeticOverflow|UNSAFE/i.test(message)) return "overflow";
  if (/ORIENTATION|mint|vault|direction/i.test(message)) return "orientation-mismatch";
  if (/quorum|source count|confidence|dispersion/i.test(message)) return "quorum-unmet";
  if (/stale|age|CLOCK_CONTEXT|regression/i.test(message)) return "stale";
  if (/pool|source config|adapter|owner|layout|PDA|account|plan moved/i.test(message)) return "unsupported-pool";
  return "noncanonical-result";
}

export function compositeNonLive(args: Readonly<{
  status: MimirShadowNonLiveStatus;
  reasonCode: string;
  composite?: MimirShadowVerifiedCompositeDefinition | null;
  observedComponentCount?: number;
  computedSlot?: bigint | null;
  computedAtUnixMs?: number | null;
  freshness?: "stale" | "unknown";
}>): MimirShadowCompositeNonLiveResult {
  const composite = args.composite ?? null;
  return {
    status: args.status,
    freshness: args.freshness ?? (args.status === "stale" ? "stale" : "unknown"),
    kind: "composite",
    reasonCode: args.reasonCode,
    compositeFeedId: composite?.compositeFeedId ?? null,
    compositeConfig: composite?.compositeConfig ?? null,
    displayName: composite?.displayName ?? null,
    quoteMint: composite?.quoteMint ?? null,
    observedComponentCount: args.observedComponentCount ?? 0,
    requiredComponentCount: composite?.components.length ?? null,
    computedSlot: args.computedSlot ?? null,
    computedAtUnixMs: args.computedAtUnixMs ?? null,
    provenance: MIMIR_SHADOW_ENGINE_PROVENANCE,
  };
}
