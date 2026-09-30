# Mimir Feed Diagnostics Spec

Status: draft v0

Goal: every Mimir feed exposes rich market information, including long-tail
asset risk signals, while the hot refresh path stays cheap enough to run inside
normal user transactions.

This spec is descriptive. Mimir reports market state; protocols decide how to
use it.

## v0.1 immutable feed boundary

For v0.1, the feed identity and policy surface are immutable after the feed is
active/finalized. There is no per-feed freeze, lifecycle/status transition, or
feed update path after finalization, even for the feed authority, registry
authority, admin, or governance. A changed source set, threshold, anchor policy,
routeability/admission policy, or any other feed-level policy change is modeled
as a new feed id.

This spec's refresh/diagnostics writers are derived-state writers only. They may
advance rings, buckets, TWAP, diagnostics, and snapshots from the selected real
pool/market accounts. They must not write arbitrary prices, mutate feed config,
mutate the sourcing plan, or treat fixture data as release proof.

## Design Targets

- Every feed has the same decoded diagnostics shape.
- Long-tail and newly launched assets must use the same read surface, with
  explicit quality/risk flags instead of protocol-specific behavior.
- Feed config, selected source set, policy hashes, and admission commitments are
  fixed for an active/finalized feed; changes require a new feed id.
- The full refresh path updates the complete current feed state and all linked
  pool/market accounts for the selected sourcing plan:
  source rings, source buckets, feed bucket, feed TWAP, latest diagnostics, and
  optional snapshot compatibility.
- The hot path is a single atomic refresh + verify + read transaction. It must
  support an early-exit freshness branch so repeated refresh-then-read
  transactions in the same fresh slot/window do not reparse every pool.
- No on-chain pool discovery.
- No on-chain external HTTP/API data.
- No Pyth full-verify path inside the hot refresh.
- No dynamic account vectors in account data.
- No floating point.
- No expensive read-time computation for consumers.
- Diagnostics update must be incremental and derived from accounts already used
  by the refresh path.

## Definitions

`FeedBucket` is the current executable price bucket. It is close to spot, but
already filtered through Mimir source validation, source-bucket aggregation,
median pricing, and dispersion limits.

`FeedTwap` is a rolling state derived from feed buckets or rings. It is not a
separate source in the price median. It is a second signal for stability,
divergence checks, and slow-moving risk policies.

`FeedDiagnosticsLatest` is a compact PDA that stores the latest standard
diagnostic view for a feed. It references the exact feed bucket and feed TWAP
revision used to produce the view.

`RefreshFeedAllAdaptive` is the standard path. The SDK builds one atomic
transaction containing every linked source/pool account for the selected plan,
then the program checks freshness first. If the feed is already fresh for the
requested slot/window, it exits without expensive pool parsing or aggregation.
If stale, it refreshes the complete current feed state.

## Current Core Metrics

The existing `FeedObservationBucketHeader` already carries the mandatory hot
metrics:

- `closePriceX64`
- `twapPriceX64`
- `sourceCount`
- `sourceMask`
- `coverageRatioBps`
- `newestObservationSlot`
- `sourceActivitySlotMin`
- `depthTo50BpsMin`
- `liquidityMin`
- `confidenceMaxBps`
- `spreadMaxBps`
- `maxDispersionBps`
- `revision`
- `sourceSetRevision`
- `sourceBucketUpdateCountSum`
- `selectedPlanHash`
- `correlationMaskHash`
- `aggregationHash`

The existing `FeedTwapStateHeader` already carries:

- `twapShortX64`
- `twapMediumX64`
- `twapLongX64`
- `coverageRatioBps`
- `sourceActivitySlotMin`
- `sourceMask`
- `unknownActivitySourceMask`
- `minDepthTo50BpsWindow`
- `manipulationCostFloorWindow`
- `selectedPlanHash`
- `correlationMaskHash`
- `revision`
- `sourceSetRevision`
- `maxConfidenceBps`
- `maxDispersionBps`

These fields are the no-extra-account baseline. Consumers can already read a
useful price plus freshness/depth/confidence data.

## New Account: FeedDiagnosticsLatest

PDA:

```text
["feed_diagnostics", feed_id, twap_version]
```

One latest diagnostics account per feed/twap version. This avoids creating a
new diagnostics account per bucket.

Suggested fixed size: `384` bytes for v0.

Magic:

```text
MIMIRDGN
```

Layout:

| Offset | Size | Field |
| ---: | ---: | --- |
| 0 | 8 | magic |
| 8 | 2 | version |
| 10 | 2 | headerLen |
| 12 | 4 | flags |
| 16 | 32 | feedId |
| 48 | 32 | feedBucket |
| 80 | 32 | feedTwap |
| 112 | 32 | sourcingPlan |
| 144 | 32 | selectedPlanHash |
| 176 | 32 | accountsHash |
| 208 | 8 | bucketStartSlot |
| 216 | 2 | bucketSpanSlots |
| 218 | 2 | twapVersion |
| 220 | 4 | marketFlags |
| 224 | 8 | diagnosticsRevision |
| 232 | 8 | feedBucketRevision |
| 240 | 8 | feedTwapRevision |
| 248 | 8 | sourceSetRevision |
| 256 | 8 | sourceMask |
| 264 | 2 | sourceCount |
| 266 | 2 | venueCount |
| 268 | 2 | coverageRatioBps |
| 270 | 2 | confidenceMaxBps |
| 272 | 2 | spreadMaxBps |
| 274 | 2 | dispersionBps |
| 276 | 2 | spotVsBucketTwapBps |
| 278 | 2 | spotVsTwapShortBps |
| 280 | 8 | sourceBucketUpdateCountSum |
| 288 | 8 | newestObservationSlot |
| 296 | 8 | sourceActivitySlotMin |
| 304 | 16 | spotMedianPriceX64 |
| 320 | 16 | bucketTwapPriceX64 |
| 336 | 16 | twapShortX64 |
| 352 | 16 | depthTo50BpsMin |
| 368 | 16 | liquidityMin |

For v0, this layout intentionally keeps only the most useful fields. Additional
metrics that would push the account past `384` bytes should go in v1, not into
the hot path by default.

Optional v1 fields:

- `twapMediumX64`
- `twapLongX64`
- `spotVsTwapMediumBps`
- `spotVsTwapLongBps`
- `estimatedCostToMove100BpsNative`
- `estimatedCostToMove500BpsNative`
- `estimatedCostToMove1000BpsNative`
- `liquidityAgeSlotsMin`
- `volatilityShortBps`
- `primaryVenueWeightBps`
- `retainedObservationCount`
- `anchorProvider`
- `anchorStatus`
- `anchorDivergenceBps`

## Market Flags

`marketFlags` is descriptive. It must not encode a protocol action.

```text
bit 0  SINGLE_SOURCE
bit 1  SINGLE_VENUE
bit 2  THIN_LIQUIDITY
bit 3  LOW_DEPTH
bit 4  WIDE_SPREAD
bit 5  HIGH_DISPERSION
bit 6  LOW_OBSERVATION_COUNT
bit 7  YOUNG_OR_UNKNOWN_LIQUIDITY
bit 8  SPOT_BUCKET_TWAP_DIVERGED
bit 9  SPOT_SHORT_TWAP_DIVERGED
bit 10 STALE_COMPONENT
bit 11 UNKNOWN_DEPTH
bit 12 UNKNOWN_LIQUIDITY_AGE
bit 13 ANCHOR_MISSING
bit 14 ANCHOR_DIVERGED
bit 15 SUPPORT_ONLY_SOURCE_PRESENT
bit 16 UNKNOWN_VENUE_COUNT
bit 17 LONG_TAIL
bit 18 BOOTSTRAP_LIQUIDITY
bit 19 DOMINANT_SOURCE
bit 20 MANIPULATION_COST_LOW
```

Flags are set from already available metrics and thresholds in the sourcing
plan or diagnostics policy. Unknown data should be explicit through `UNKNOWN_*`
flags instead of silently appearing safe.

## Long-Tail Asset Policy

Mimir should support small and newly launched assets by reporting stronger
market diagnostics, not by pretending that low liquidity is safe. The oracle
informs. The consuming protocol decides whether to trade, lend, liquidate, mint,
or reject.

Long-tail feeds use the same instruction path and account shapes as any other
feed. They add stricter policy thresholds and flags:

- `LONG_TAIL` when the mint is classified as thin, new, or low coverage.
- `BOOTSTRAP_LIQUIDITY` while liquidity age or retained observations are below
  the mature-feed threshold.
- `DOMINANT_SOURCE` when one pool/venue drives too much of the usable signal.
- `MANIPULATION_COST_LOW` when depth or cost-to-move is below the policy floor.
- `ANCHOR_MISSING` when no external or governance-bound anchor exists.

The feed should still output price, TWAP, freshness, depth, dispersion,
coverage, and manipulation-cost fields when available. It must never hide weak
market structure by returning only a price.

Long-tail creation from a mint address:

```text
Discover candidate pools off-chain through the SDK/indexer
Rank pools by TVL, routeable depth, volume, spread, liquidity age, freshness,
and manipulation-cost floor
Select a bounded source set that fits the hot transaction
Bind the selected accounts by sourcingPlan/account hashes
Initialize the same feed bucket, TWAP, diagnostics, and snapshot surfaces
```

USD quote selection:

```text
Evaluate direct stable-USD alternatives independently
Rank direct stable alternatives by source diversity, liquidity/depth, volume,
spread, freshness, and manipulation-cost evidence before quote-symbol tie breaks
Evaluate SOL quote alternatives only as composite USD routes
Require an explicit canonical SOL/<quote> feed id before returning a SOL-quoted USD route
Reject standard single-feed creation for a returned SOL-quoted USD route until a
conversion-aware/composite path is used
```

Quote admission is a program invariant. The Mimir program accepts the canonical
mainnet SOL, USDC, and USDT identities. Localnet uses those exact mainnet token,
Mimir program, venue-program, venue-config, account-layout, and admission-policy
identities. The SDK may rank candidate pools, but it cannot make an arbitrary
stable mint valid for a finalized feed.

The current v0.1 feed config binds one quote mint per feed. Combining USDC and
USDT into the same on-chain feed requires a future multi-quote source model or a
separate stable-USD synthetic layer; until then the SDK may compare stable
alternatives off-chain, but the selected immutable feed still commits to one
quote mint and one source set.

The program does not trust SDK ranking. It verifies owners, PDAs, account
bindings, source count, coverage, freshness, dispersion, confidence, spread,
depth, liquidity, and revision rules from the accounts provided in the
transaction.

Long-tail CU rules:

- No on-chain discovery or program-account scan.
- No unbounded pool list.
- No historical traversal during user refresh.
- Routeable-depth and manipulation-cost summaries must be bounded and derived
  from already selected accounts.
- Expensive calibration can happen off-chain, then be bound through hashes and
  governance/admission state.
- If the selected source set cannot fit inside the standard atomic transaction,
  the feed is not eligible for the default hot path until sources are capped,
  account layout is compressed, or v0/ALT support is used.

Recommended long-tail thresholds are feed-policy inputs, not hardcoded global
constants:

| Signal | Purpose |
| --- | --- |
| minimum source count | avoid one-pool truth when alternatives exist |
| minimum venue count | reduce same-venue/correlated failure |
| minimum liquidity age slots | detect bootstrapped or temporary liquidity |
| minimum depth to 50 bps | bound local execution risk |
| minimum manipulation cost floor | estimate capital needed to move the feed |
| maximum dominant source weight | expose concentration |
| maximum spread/dispersion/confidence | reject noisy or inconsistent markets |
| minimum retained observation count | distinguish new signal from stable signal |

## Refresh Design

The standard consumer refresh updates all current feed accounts in one
transaction. Keeper/backfill jobs can be heavier, but the product path for a
protocol consuming Mimir is a single atomic transaction.

### Standard Atomic Path

This is the main and default Mimir oracle path. The user/protocol calls refresh
and read in the same transaction.

```text
Check current feed freshness internally
If stale: refresh selected source rings from real linked pools/markets
If stale: refresh current source buckets
If stale: refresh current feed bucket
If stale: refresh feed TWAP from retained buckets
If stale: refresh latest diagnostics
Verify
Consumer instruction reads Mimir accounts
```

The SDK exposes this as:

```ts
client.buildRefreshAndReadPlan({
  mintAddress,
  bucketStartSlot,
  snapshotPolicy,
  fusedRefresh,
  consumerInstruction
})
```

The SDK must include every account needed by the stale branch even when the feed
is probably fresh:

- source config accounts
- linked pool/market accounts
- linked vault accounts
- linked tick-array/bin-array/book accounts
- source ring and source bucket accounts
- feed bucket, feed TWAP and diagnostics accounts
- verify/admission accounts
- consumer accounts

```text
if feedBucket/feedTwap/diagnostics already satisfy requested freshness:
    write nothing
    return success
else:
    parse real linked pools/markets
    refresh source rings
    refresh source buckets
    refresh feed bucket
    refresh feed twap
    refresh diagnostics
```

The early exit avoids expensive compute but not transaction account-list bytes.
That is acceptable for the main product path because the purpose of Mimir is
atomic refresh + read. If the account list does not fit, the feed/source set is
too large for the hot path and must be reduced or supported by ALT/v0
transactions before it is treated as a standard consumer feed.

No-op fresh branches must not write telemetry by default. A writable counter on
every transaction would create account-lock contention and defeat the low-CU
goal.

### Keeper Path

The keeper path can backfill missing historical buckets and update TWAP windows.
It is allowed to be heavier than the user path, but it must not be required for
correctness. A user transaction can still refresh the current feed state.

### Scope of "All Feed Accounts"

`RefreshFeedAll` means all accounts needed by the selected sourcing plan for
the current bucket window:

- `FeedConfig`
- `SourcingPlan`
- selected `SourceConfig` accounts
- selected adapter pool/market accounts
- selected token vault accounts
- selected tick-array/bin-array/book accounts required by the selected adapters
- selected `SourceRing` accounts
- selected current `SourceBucket` accounts
- current `FeedBucket`
- retained feed buckets required for TWAP windows
- `FeedTwap`
- `FeedDiagnosticsLatest`
- optional `FeedSnapshot` compatibility account
- optional non-writable `OracleAdmission` account for Tier-A verification

It does not mean:

- every historical feed bucket
- every discovered pool for the mint
- every possible DEX on Solana
- external API data
- Pyth full verification in the hot path

## Program Instruction

### RefreshFeedAllAdaptive

Add:

```text
RefreshFeedAllAdaptive
RefreshFeedDiagnosticsFromBucket
```

`RefreshFeedAllAdaptive` is the main instruction family. It includes the linked
pool/source accounts, performs the program-side freshness branch before any
expensive pool parsing, refreshes stale state, verifies the result, and leaves
the snapshot/read accounts ready for the following consumer instruction.

Accounts:

```text
payer writable signer
feedDiagnostics writable
feedBucket writable
feedTwap writable
feedSnapshot writable
sourcingPlan readonly
systemProgram readonly
selected sourceConfig accounts readonly
selected pool/market/vault/tick/bin/book accounts readonly
selected sourceRing/sourceBucket accounts writable
verify/admission accounts readonly
```

If selected source config accounts are omitted, `venueCount` must be `0` and
`UNKNOWN_VENUE_COUNT` must be set. The canonical SDK builder should include the
selected source config accounts so every standard feed has venue diagnostics.

`RefreshFeedDiagnosticsFromBucket` may exist as a compatibility or migration
instruction, but the canonical consumer path must not require the user to choose
between separate read/refresh variants. The SDK should compose the standard
refresh/read transaction by mint address.

## CU Budgets

Targets, not guarantees:

| Path | Target |
| --- | ---: |
| Decode/read diagnostics in consumer | `< 1k CU` |
| `RefreshFeedDiagnosticsFromBucket` | `< 4k CU` |
| `RefreshFeedAllAdaptive` fresh early exit | `< 8k CU` measured for current fused source-set+TWAP no-op |
| Current source bucket refresh | no material increase |
| Current feed bucket refresh | no material increase |
| Current feed TWAP refresh | no material increase |
| 3-source `RefreshFeedAll` hot path | `< 140k CU` |
| 5-source `RefreshFeedAll` hot path | `< 190k CU` |

The diagnostics account must not force routeable-depth traversal, Pyth full
verification, historical backfill, or pool discovery in the hot path.

Refresh instructions do not return price data directly. They make the
information available by writing or validating Mimir accounts. The SDK reads
`FeedBucket`, `FeedTwap`, and `FeedDiagnosticsLatest` after transaction
confirmation or includes a consumer instruction that reads those accounts in the
same transaction.

## Per-Slot Economics

The economic rule should reward state-changing refreshes, not every read.
Charging or writing a shared meter on every fresh early-exit creates account
lock contention and defeats the low-CU goal.

Recommended rule:

```text
state-changing refresh: may earn a per-slot/per-bucket reward
fresh no-op refresh: no expensive compute, no reward
fresh early-exit read: no extra write, no reward, no fee by default
```

Superseded future-only incentive sketch, retained only as rejected design
context:

```text
FeedRefreshIncentive
seeds = ["feed_refresh_incentive", feed_id]
```

The active fee-sharing direction is the lamport `FeedFeeVault` model from the
additional spec: charge only successful state-advancing refresh publication,
charge nothing for fresh no-op, failed refresh, RPC reads, or verify-only reads,
and distribute accumulated lamports later through claim instructions. Do not
implement both incentive and fee-vault accounting in the same v0.1 surface.

Do not add these fields in v0.1:

```text
feedId
rewardVault
rewardMint
rewardPerBucket
minSlotsBetweenRewards
lastRewardedBucketStartSlot
lastRewardedRefreshSlot
lastRefresher
totalRewardsPaid
```

Reward condition:

- The refresh must change at least one of:
  - source ring newest slot,
  - source bucket update count,
  - feed bucket revision,
  - feed TWAP revision,
  - diagnostics revision.
- The refreshed bucket must be newer than `lastRewardedBucketStartSlot` or pass
  `minSlotsBetweenRewards`.
- The feed must pass the configured minimum quality/freshness checks after the
  refresh.

This lets projects fund freshness without charging every repeated same-slot
consumer. A protocol can still charge its own users off-chain or in its own
program, but Mimir should avoid mandatory write contention on every read.

Anti-spam:

- No reward for early exit.
- No reward for same bucket unless policy explicitly allows multiple rewarded
  source-set revisions.
- Reward claim should be bundled into state-changing refresh when possible.
- Reward vault writes are optional and can be disabled for feeds that do not
  need incentives.

## Low CU Rules

- Use fixed-size account layouts.
- Store `u16` bps metrics instead of high-precision ratios where possible.
- Store `u64` slots and revisions.
- Store `u128` only for prices and native liquidity/depth amounts.
- Use bitmasks for flags and source masks.
- Keep max selected source count bounded by the sourcing plan.
- Do not sort beyond the small selected source set already required by the feed
  bucket median.
- Do not read token account histories.
- Do not scan owner/program accounts inside the program.
- Do not parse all tick/bin arrays unless the selected bounded diagnostics
  policy requires it.
- Reuse values already written into `FeedBucket` and `FeedTwap`.

## Consistency Checks

`FeedDiagnosticsLatest` is valid only if:

- `feedDiagnostics.feedId == feedBucket.feedId == feedTwap.feedId`
- `feedDiagnostics.feedBucket == feedBucket.key`
- `feedDiagnostics.feedTwap == feedTwap.key`
- `feedDiagnostics.sourcingPlan == sourcingPlan.key`
- `feedDiagnostics.selectedPlanHash == feedBucket.selectedPlanHash`
- `feedDiagnostics.selectedPlanHash == feedTwap.selectedPlanHash`
- `feedDiagnostics.feedBucketRevision == feedBucket.revision`
- `feedDiagnostics.feedTwapRevision == feedTwap.revision`
- `feedDiagnostics.sourceSetRevision <= min(feedBucket.sourceSetRevision, feedTwap.sourceSetRevision)`
- `feedDiagnostics.diagnosticsRevision` is monotonic
- if `venueCount != 0`, selected source config accounts prove that value

Consumers that require diagnostics should verify these bindings before using
the diagnostics account.

## Feed Creation Requirement

Every new feed should have a diagnostics PDA reserved or created during feed
initialization. If the account is not yet initialized, SDK reads must still
return the same diagnostics shape with:

```text
marketFlags |= STALE_COMPONENT
marketFlags |= UNKNOWN_DEPTH when depth unavailable
marketFlags |= UNKNOWN_LIQUIDITY_AGE when age unavailable
marketFlags |= UNKNOWN_VENUE_COUNT when source configs were not read
```

No protocol should need per-feed custom decoding.

## SDK API

High-level read:

```ts
const oracle = await mimir.getOracleByMint({
  mintAddress,
  quoteMintAddress,
});
```

Returns:

```ts
{
  feedId,
  price: {
    spotMedianPriceX64,
    bucketTwapPriceX64,
    twapShortX64,
    exponent
  },
  quality: {
    sourceCount,
    venueCount,
    coverageRatioBps,
    confidenceMaxBps,
    spreadMaxBps,
    dispersionBps
  },
  depth: {
    depthTo50BpsMin,
    liquidityMin
  },
  freshness: {
    newestObservationSlot,
    sourceActivitySlotMin
  },
  diagnostics: {
    marketFlags,
    spotVsBucketTwapBps,
    spotVsTwapShortBps,
    sourceBucketUpdateCountSum
  },
  accounts: {
    feedConfig,
    sourcingPlan,
    feedBucket,
    feedTwap,
    feedDiagnostics
  }
}
```

High-level atomic refresh + read:

```ts
const client = createMintOracleClient({
  defaultQuoteMintAddress: quoteMintAddress,
  cluster,
  sourceIndices,
});

const plan = client.buildRefreshAndReadPlan({
  mintAddress,
  bucketStartSlot,
  snapshotPolicy,
  fusedRefresh,
  consumerInstruction,
});
```

The SDK should build one atomic transaction. It always includes the accounts
needed by the stale branch because the program decides freshness internally. If
packet/CU limits are exceeded, the SDK should report the limiting accounts and
recommend source capping or v0/ALT support; it should not silently degrade into
a separate consumer path.

## Implementation Iterations

### Iteration 1: Spec + SDK Decode

- Add `FeedDiagnosticsLatest` TypeScript layout/types.
- Add PDA helper.
- Add decode/verify helpers.
- Add SDK fallback shape when diagnostics account is missing.
- No program change yet.

### Iteration 2: Program Diagnostics Instruction

- Add constants/seeds/magic.
- Add `RefreshFeedAllAdaptive`.
- Keep `RefreshFeedDiagnosticsFromBucket` only as compatibility/migration if
  useful.
- Write diagnostics from existing `FeedBucket`, `FeedTwap`, and `SourcingPlan`.
- Preserve `FeedSnapshot` read compatibility.
- Add native unit tests.
- Add localnet E2E.

### Iteration 3: RefreshFeedAll SDK

- Add the high-level `createMintOracleClient(...).buildRefreshAndReadPlan` path.
- Add feed creation by `mintAddress` using discovered and ranked pools.
- Compose existing source-ring, source-bucket, feed-bucket, feed-twap, diagnostics, verify and consumer instructions.
- Add packet/CU profiling.
- Add offline localnet reports that use exact mainnet identities.

### Iteration 3b: Long-Tail Feed Support

- Add long-tail diagnostics flags and decode helpers.
- Add SDK long-tail creation policy from mint address.
- Add local/offline fixtures for thin liquidity, dominant source, young
  liquidity, and low manipulation-cost feeds; do not use those fixtures as
  substitute release evidence.
- Prove the same atomic refresh/read path remains within CU/account limits.

### Iteration 4: Refresh Fee Vault Enforcement

- Add fee-aware refresh builders for `FeedFeeVault`.
- Charge only successful state-changing refresh publication.
- Ensure fresh early-exit does not write fee state or transfer lamports.
- Profile account-lock impact before enabling claims on hot feeds.

### Iteration 5: Optional Fused Instruction

- Add `RefreshFeedBucketAndDiagnostics` only if profiling shows the extra
  instruction is meaningfully worse than fusing.

### Iteration 6: Diagnostics v1

- Add routeable-depth cost-to-move metrics.
- Add liquidity-age metrics where adapters can derive them cheaply.
- Add anchor divergence fields when anchor admission is present.

## Non-Goals

- Mimir does not decide whether a protocol can use a feed.
- Mimir does not rank every pool on-chain.
- Mimir does not fetch DefiLlama, Jupiter, Pyth Hermes, or any API on-chain.
- Mimir does not force Pyth full verification in the hot user path.
- Mimir does not make low-liquidity feeds appear safe.

## Product Summary

Every feed should expose the same rich information. Thin feeds should not be
hidden; they should be described accurately. The cheap path is achieved by
storing metrics during refresh and making consumers read fixed-size already
computed fields.
