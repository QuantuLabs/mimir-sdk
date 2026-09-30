export type MimirShadowSourceFamily =
  | "orca-whirlpool"
  | "raydium-clmm"
  | "raydium-cpmm"
  | "meteora-dlmm"
  | "meteora-damm-v2"
  | "pumpswap"
  | "raydium-amm-v4";

export type MimirShadowAdapterType = 0 | 1 | 2 | 3 | 4 | 6 | 7;

export interface MimirShadowAccount {
  readonly address: string;
  readonly owner: string;
  readonly lamports: bigint;
  readonly executable: boolean;
  readonly data: Uint8Array;
}

export interface MimirShadowReadPlan {
  readonly schema: "mimir-shadow-read-plan-v1";
  readonly addresses: readonly string[];
  readonly roles: readonly Readonly<{
    address: string;
    role: string;
    sourceIndex: number | null;
  }>[];
  readonly planHash: string;
}

export interface MimirShadowSource {
  readonly sourceIndex: number;
  readonly family: MimirShadowSourceFamily;
  readonly descriptorId: string;
  readonly descriptorHash: string;
  readonly adapterType: MimirShadowAdapterType;
  readonly adapterVersion: 0 | 1;
  readonly token2022Mint: string | null;
  readonly programId: string;
  readonly sourceConfig: string;
  readonly sourceRing: string;
  readonly pool: string;
  readonly baseMint: string;
  readonly quoteMint: string;
  readonly baseVault: string;
  readonly quoteVault: string;
  readonly direction: "quote-per-base";
  readonly poolReadPlan: MimirShadowReadPlan;
}

export interface MimirShadowSourceSet {
  readonly schema: "mimir-shadow-source-set-v1";
  readonly sourceSetId: string;
  readonly mimirProgramId: string;
  readonly programDataSha256: string;
  readonly feedConfig: string;
  readonly registry: string;
  readonly sourcingPlan: string;
  readonly baseMint: string;
  readonly quoteMint: string;
  readonly direction: "quote-per-base";
  readonly requiredSourceCount: 1 | 2 | 3 | 4 | 5;
  readonly sources: readonly MimirShadowSource[];
  readonly readPlan: MimirShadowReadPlan;
}

export type MimirShadowSourceSetInput = Readonly<
  Omit<MimirShadowSourceSet, "schema" | "sourceSetId" | "sources" | "readPlan"> & {
    sources: readonly Readonly<
      Omit<MimirShadowSource, "poolReadPlan"> & {
        poolReadPlan: Readonly<{
          addresses: readonly string[];
          roles: readonly Readonly<{ address: string; role: string }>[];
        }>;
      }
    >[];
  }
>;

export interface MimirShadowCoherentSnapshot {
  readonly schema: "mimir-shadow-coherent-snapshot-v1";
  readonly context: Readonly<{
    slot: bigint;
    readAtUnixMs: number;
    addresses: readonly string[];
  }>;
  readonly accounts: readonly MimirShadowAccount[];
}

export interface MimirShadowFeedCacheEntry {
  readonly sourceSet: MimirShadowSourceSet;
  readonly snapshot: MimirShadowCoherentSnapshot;
}

export interface MimirShadowVerifiedCompositeDefinition {
  readonly schema: "mimir-shadow-verified-composite-v1";
  readonly compositeFeedId: string;
  readonly compositeConfig: string;
  readonly configVersion: 1;
  readonly identityAsset: string;
  readonly displayName: string;
  readonly verificationStatus: "verified";
  readonly verifiedAtSlot: bigint;
  readonly quoteMint: string;
  readonly priceExponent: number;
  readonly maxSnapshotAgeSlots: number;
  readonly maxComponentSnapshotAgeSlots: number;
  readonly maxComponentConfidenceBps: number;
  readonly maxComponentDispersionBps: number;
  readonly solConversionSourceConfig: string | null;
  readonly components: readonly Readonly<{
    feedId: string;
    sourceConfig: string;
    quantityX64: bigint;
  }>[];
}

export interface MimirShadowAccountReader {
  readCoherent(request: Readonly<{
    addresses: readonly string[];
    commitment: "finalized";
    minContextSlot?: bigint;
    signal?: AbortSignal;
  }>): Promise<MimirShadowCoherentSnapshot>;
}

export interface MimirShadowEngineProvenance {
  readonly schema: "mimir-shadow-engine-provenance-v1";
  readonly packageName: "mimir-shadow";
  readonly packageVersion: "0.1.0";
  readonly engineId: `sha256:${string}`;
  readonly runnerSourceCommit: string;
  readonly observerBlobIds: readonly string[];
  readonly coreSourceCommit: string;
  readonly coreSourceTree: string;
  readonly coreSourceDirty: boolean;
  readonly coreSourceTrackedDiffSha256: string;
  readonly canonicalSbfSourceCommit: string;
  readonly canonicalSbfSourceTree: string;
  readonly canonicalSbfSourceDirty: boolean;
  readonly canonicalSbfTrackedDiffSha256: string;
  readonly canonicalSbfManifestSha256: string;
  readonly canonicalSbfSha256: string;
  readonly canonicalSbfSize: number;
  readonly wasmSize: number;
  readonly wasmProvenanceSha256: string;
  readonly canonicalArtifactAudit: "PASS_CANONICAL_ARTIFACTS";
  readonly engineArtifactSha256: readonly string[];
  readonly wasmSha256: string;
  readonly vectorSha256: readonly string[];
}

export type MimirShadowNonLiveStatus =
  | "stale"
  | "quorum-unmet"
  | "unsupported-pool"
  | "rpc-unavailable"
  | "orientation-mismatch"
  | "overflow"
  | "noncanonical-result";

export interface MimirShadowLiveResult {
  readonly status: "live";
  readonly freshness: "fresh";
  readonly baseMint: string;
  readonly quoteMint: string;
  readonly sourceSetId: string;
  readonly mimirProgramId: string;
  readonly programDataSha256: string;
  readonly direction: "quote-per-base";
  readonly priceX64: bigint;
  readonly priceMantissa: bigint;
  readonly priceExponent: number;
  readonly confidenceBps: number;
  readonly dispersionBps: number;
  readonly maxRecommendedNotional: bigint;
  readonly manipulationCostFloor: bigint;
  readonly sourceMask: bigint;
  readonly sourceCount: number;
  readonly requiredSourceCount: number;
  readonly computedSlot: bigint;
  readonly computedAtUnixMs: number;
  readonly readAtUnixMs: number;
  readonly oldestSourceActivitySlot: bigint;
  readonly validUntilSlot: bigint;
  readonly provenance: MimirShadowEngineProvenance;
  readonly nextReadPlan: MimirShadowReadPlan;
}

export interface MimirShadowNonLiveResult {
  readonly status: MimirShadowNonLiveStatus;
  readonly freshness: "stale" | "unknown";
  readonly reasonCode: string;
  readonly baseMint: string | null;
  readonly quoteMint: string | null;
  readonly sourceSetId: string | null;
  readonly mimirProgramId: string | null;
  readonly programDataSha256: string | null;
  readonly direction: "quote-per-base" | null;
  readonly observedSourceCount: number;
  readonly requiredSourceCount: number | null;
  readonly computedSlot: bigint | null;
  readonly computedAtUnixMs: number | null;
  readonly provenance: MimirShadowEngineProvenance;
  readonly nextReadPlan?: MimirShadowReadPlan;
  readonly priceX64?: never;
  readonly priceMantissa?: never;
  readonly priceExponent?: never;
}

export type MimirShadowResult = MimirShadowLiveResult | MimirShadowNonLiveResult;

export interface MimirShadowCompositeComponentResult {
  readonly feedId: string;
  readonly sourceConfig: string;
  readonly quantityX64: bigint;
  readonly sourceQuoteMint: string;
  readonly usedSolConversion: boolean;
  readonly priceX64: bigint;
  readonly contributionX64: bigint;
  readonly snapshotSlot: bigint;
}

export interface MimirShadowCompositeLiveResult {
  readonly status: "live";
  readonly freshness: "fresh";
  readonly kind: "composite";
  readonly projectionMode: "current-source";
  readonly compositeFeedId: string;
  readonly compositeConfig: string;
  readonly identityAsset: string;
  readonly displayName: string;
  readonly quoteMint: string;
  readonly direction: "quote-per-composite-unit";
  readonly priceX64: bigint;
  readonly priceMantissa: bigint;
  readonly priceExponent: number;
  readonly priceLowerX64: bigint;
  readonly priceUpperX64: bigint;
  readonly confidenceBps: number;
  readonly dispersionBps: number;
  readonly maxRecommendedNotional: bigint;
  readonly manipulationCostFloor: bigint;
  readonly componentCount: 1 | 2 | 3 | 4 | 5;
  readonly components: readonly MimirShadowCompositeComponentResult[];
  readonly computedSlot: bigint;
  readonly computedAtUnixMs: number;
  readonly readAtUnixMs: number;
  readonly oldestComponentSnapshotSlot: bigint;
  readonly oldestComponentActivitySlot: bigint;
  readonly validUntilSlot: bigint;
  readonly provenance: MimirShadowEngineProvenance;
}

export interface MimirShadowCompositeNonLiveResult {
  readonly status: MimirShadowNonLiveStatus;
  readonly freshness: "stale" | "unknown";
  readonly kind: "composite";
  readonly reasonCode: string;
  readonly compositeFeedId: string | null;
  readonly compositeConfig: string | null;
  readonly displayName: string | null;
  readonly quoteMint: string | null;
  readonly observedComponentCount: number;
  readonly requiredComponentCount: number | null;
  readonly computedSlot: bigint | null;
  readonly computedAtUnixMs: number | null;
  readonly provenance: MimirShadowEngineProvenance;
  readonly priceX64?: never;
  readonly priceMantissa?: never;
  readonly priceExponent?: never;
}

export type MimirShadowCompositeResult =
  | MimirShadowCompositeLiveResult
  | MimirShadowCompositeNonLiveResult;
