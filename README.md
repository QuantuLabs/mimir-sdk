# Mimir SDK

TypeScript SDK for Mimir snapshot decoding, PDA derivation, and instruction
construction.

This SDK is intentionally separate from the Pinocchio program repository.

## Beta identity facade

The browser-safe beta entry point is `@quantulabs/mimir-sdk/beta`. It exposes
one injected client with methods including `listPoolSources`,
`searchSpotPools`, `prepareSimpleFeed`, `prepareCompositeFeed`, and
`inspectFeedOwnership`. Preparation returns one unsigned, message-first
Transaction v1 plus a review and proof-complete expected writes. The creation
path has no lookup tables, fallback, or split transaction; the SDK never sends
or chooses an RPC endpoint.

```ts
import {
  createMimir8004IdentityAdapter,
  MIMIR_BETA_MPL_CORE_PROGRAM_ID,
  MIMIR_BETA_SYSTEM_PROGRAM_ID,
} from "@quantulabs/mimir-sdk/beta";
import { address } from "@solana/kit";

const identity = createMimir8004IdentityAdapter({
  cluster: "localnet",
  mimirProgramId: address("<MIMIR_PROGRAM_ADDRESS>"),
  agentRegistryProgramId: address("<AGENT_REGISTRY_8004_ADDRESS>"),
  mplCoreProgramId: MIMIR_BETA_MPL_CORE_PROGRAM_ID,
  systemProgramId: MIMIR_BETA_SYSTEM_PROGRAM_ID,
  physicalCollection: address("<MPL_CORE_COLLECTION_ADDRESS>"),
  collectionPointer: "c1:<LOWERCASE_BASE32_POINTER>",
});
```

Every deployment value is explicit; there are no cluster or address defaults. Mimir authenticates identity and the current MPL Core owner only. Consumer protocols enforce trading, fee, revenue, governance, and other economic rights at their own trustless boundary.

Classic tag-80 and composite tag-81 activation are the terminal Create Feed
steps. A newly activated feed is `awaiting first refresh`; oracle/source refresh
is a separate keeper or consumer lifecycle, not another creation signature.
See [`docs/BETA_QUICKSTART.md`](./docs/BETA_QUICKSTART.md) for the injected
discovery, staged receipt, finalized Transaction v1 evidence, and ownership flow. That
quickstart ships in the npm tarball and includes the application-owned identity
signing boundary: the app partially signs the exact reviewed message with a
fresh in-memory asset `CryptoKeyPair`, forwards opaque raw v1 bytes to Wallet
Standard once, verifies both signatures, and persists the public stage
receipt before one raw send. The ephemeral signer is discarded
only after finalization or explicit terminal abandon. The SDK accepts the
memory-only key only for that immediate partial-sign call; it never persists a
key, sends, or selects an RPC endpoint.

```bash
NO_DNA=1 npm install
NO_DNA=1 npm run check
```

## Supported identities

Mint-oracle discovery and verification support only `mainnet` and `localnet`.
Localnet uses the exact mainnet Mimir program, token, venue-program,
venue-config, account-layout, and admission-policy identities; it is an
execution environment, not a separate identity profile. The beta flow is
documented in [`docs/BETA_QUICKSTART.md`](./docs/BETA_QUICKSTART.md).

## Transaction Policy

The production SDK path is v0 + ALT only. High-level mint builders expose
`buildMintOracleRefreshAndReadPlan` for account discovery and
`buildMintOracleRefreshAndReadTransaction` for the actual transaction. The
transaction builder requires at least one `AddressLookupTableAccount`, rejects
messages that do not use an ALT, and fails by default if the serialized packet
is above the 1,232-byte Solana limit. Legacy serialization is kept only in
profile scripts as historical comparison evidence.

## Localnet verification

Use the active `localnet:*` commands in `package.json`. Every localnet fixture
must use the exact mainnet Mimir program, token, venue-program, venue-config,
account-layout, and admission-policy identities. Localnet-only or testnet
identities are not release evidence.

## Raydium CPMM Source Graphs

`computeCpmmSourceAccountsHash`, `computeTwoCpmmSourcesAccountsHash`,
`computeThreeCpmmSourcesAccountsHash`, and
`computeFourCpmmSourcesAccountsHash` plus
`computeFiveCpmmSourcesAccountsHash` mirror the on-chain
`SourcingPlan.accounts_hash` derivations used by the CPMM refresh paths. Use
them when building CPMM-backed plans so the program can bind source configs,
Raydium pools, vaults, mints, token programs, and vault authorities before it
materializes source rings.

`computeOrcaWhirlpoolSourceAccountsHash`,
`computeMeteoraDlmmSourceAccountsHash`,
`computeMeteoraDlmmRouteableSourceAccountsHash`,
`computeRaydiumClmmSourceAccountsHash`,
`computeRaydiumClmmRouteableSourceAccountsHash`,
`computeOrcaRaydiumClmmSourcesAccountsHash`,
`computeMeteoraRaydiumClmmSourcesAccountsHash`,
`computeOrcaMeteoraDlmmSourcesAccountsHash`, and
`computeOrcaMeteoraRaydiumClmmSourcesAccountsHash` mirror the fixed non-CPMM
source graph domains for single-source and fixed multi-source spot+TWAP paths.
The routeable Meteora helper binds lower/active/upper `BinArray` accounts to the
on-chain `MIMIR_ACCOUNTS_METEORA_DLMM_ROUTEABLE_V1` domain, and the routeable
Raydium helper binds lower/active/upper `TickArray` accounts to
`MIMIR_ACCOUNTS_RAYDIUM_CLMM_ROUTEABLE_V1`.

`cpmmZeroFeeImmediateUnwindBounds` mirrors the on-chain/Kani-checked CPMM
manipulation-cost lower-bound helper for the current 10/50/100 bps profiles.
It uses bigint arithmetic with explicit u128 overflow checks and returns
`capitalRequiredUpQuote`, `capitalRequiredDownQuote`, `capitalRequiredFloor`,
and the current zero-fee immediate-unwind `economicLossFloor`.

`meteoraDlmmPriceFromIdX64` mirrors the on-chain Meteora active-bin Q64.64
price helper, including the bounded exponent domain and overflow behavior. Use
it to precompute or verify DLMM spot fixtures and source-plan assumptions.

`squareQ64ToX64`, `normalizedDirectQ64PriceX64`,
`normalizedInverseQ64PriceX64`, and `normalizedCpmmPriceX64` mirror the
on-chain CLMM/CPMM price-normalization helpers, including u128 overflow checks,
decimal bounds, GCD reduction, and direct/inverse direction handling. Use them
to precompute Orca Whirlpool, Raydium CLMM, and CPMM spot fixtures without
drifting from the Pinocchio program's integer rounding.

For HFT flows, `createRefreshCpmmSourceAndFeedTwapInstruction` builds the
single-source atomic instruction that refreshes the CPMM source ring and the
canonical existing TWAP state in one on-chain call. The TWAP writer uses a
bounded median across accepted source prices (midpoint for an even source count)
and rejects prices outside the live plan's max-dispersion bound. The two-source,
three-source, four-source, and five-source CPMM builders extend that shape with
fixed 240/333/426/519-byte payloads, measured locally at `59,830`, `83,879`,
`108,248`, and `132,475 CU`. Use a v0 transaction and ALT once consumer
accounts are appended. The multi-ring TWAP refresh instruction still keeps all
source rings read-only; the four- and five-source atomic paths are TierA
candidates only after anchor agreement and per-feed calibration are complete.

For single-source non-CPMM freshness, the SDK also exposes
`createRefreshOrcaWhirlpoolSourceAndFeedTwapInstruction`,
`createRefreshMeteoraDlmmSourceAndFeedTwapInstruction`, and
`createRefreshRaydiumClmmSourceAndFeedTwapInstruction`. Each emits a 147-byte
payload that refreshes the venue spot ring and existing TWAP in one instruction;
they measure `40,145`, `40,823`, and `39,992 CU` locally. Meteora can enforce a
visible active-bin-array depth floor. `createRefreshSourceRingFromMeteoraDlmmRouteableInstruction`
emits the 12-meta lower/active/upper `BinArray` source-ring variant for the
bounded three-array routeable window, and
`createRefreshSourceRingFromRaydiumClmmRouteableInstruction` emits the analogous
12-meta lower/active/upper `TickArray` Raydium CLMM variant. These remain
TierC/agent paths until production routeable-depth calibration, anchor/parity,
and manipulation-cost admission are implemented.

The fixed multi-source non-CPMM HFT builders are
`createRefreshOrcaRaydiumClmmSourcesAndFeedTwapInstruction`,
`createRefreshMeteoraRaydiumClmmSourcesAndFeedTwapInstruction`,
`createRefreshOrcaMeteoraDlmmSourcesAndFeedTwapInstruction`, and
`createRefreshOrcaMeteoraRaydiumClmmSourcesAndFeedTwapInstruction`. The current
local measurements are `63,363`, `64,021`, `64,184`, and `89,826 CU` with exact
account graph bindings for the respective fixed source orders. These are still
TierC/agent freshness paths, not TierA depth or anchor claims.

To reproduce packet-size profiles for AtomicLite4/5 plus a small consumer
instruction:

```bash
NO_DNA=1 npm run profile:atomiclite4-alt
NO_DNA=1 npm run profile:atomiclite5-alt
```

They write `reports/atomiclite4-alt-profile-latest.json` and
`reports/atomiclite5-alt-profile-latest.json` for CPMM4/5. These scripts
serialize locally with a synthetic blockhash and do not use RPC, load keypairs,
sign, or send.

OpenBook remains support-only research metadata, not a v0.1 executable oracle
path.

## Bucket Keeper Windows

`bucketStartForSlot`, `feedBucketWindowStartSlots`,
`sourceBucketPdasForStart`, `feedBucketPdasForWindow`,
`planBucketKeeperWindow`, `planBucketKeeperCadence`, and
`createRefreshFeedTwapFromBucketWindowInstruction` provide the canonical SDK
side retention and bounded catch-up policy for compact bucket keepers.

The helper aligns the current slot down to `bucket_span_slots`, derives the
current source/feed bucket PDAs to refresh, returns the oldest-to-newest
retained feed-bucket window used by `RefreshFeedTwapFromBuckets`, and exposes a
`staleBeforeBucketStartSlot` cutoff for off-chain pruning.
`planBucketKeeperCadence` extends that plan with a production keeper cursor:
given the latest contiguous feed bucket and latest TWAP end bucket observed by
the keeper, it returns the missing retained bucket starts, a bounded
oldest-to-newest feed-bucket refresh batch, whether the retained window is
complete enough to refresh TWAP, and the next wake slot. It deliberately does
not choose expected update counts or revisions; the on-chain instructions still
enforce exact previous update counts, exact revision transitions, contiguous
bucket coverage, and read-only retained buckets. It is not a TierA
bucket-derived summary claim.

`buildBucketKeeperDaemonRun` turns that cadence plan plus observed source bucket
update counts, feed bucket revisions, source ring PDAs, and the current TWAP
revision into ordered instruction batches and telemetry. If the retained window
is complete but the exact TWAP revision is not supplied, the run reports
`MissingExpectedTwapRevision` and omits the TWAP instruction instead of guessing
a revision.

`evaluateBucketKeeperHealth` turns the daemon telemetry into a deterministic
supervision report with `ok`/`warn`/`critical` severity, slot-lag detection,
remaining backfill thresholds, saturated-batch warnings, missing TWAP revision
alerts, and due-but-empty run warnings. It is a pure helper for keeper process
monitoring and does not send transactions or relax the on-chain revision guards.

`summarizeFeedTwapFromBuckets` mirrors the retained-bucket TWAP summary that the
program writes from `RefreshFeedTwapFromBuckets`: it validates the contiguous
oldest-to-newest feed-bucket window, derives short/medium/long TWAPs, carries
the conservative depth/liquidity/confidence/dispersion fields, and rejects stale
or over-dispersed windows. `evaluateFeedBucketDerivedPolicy` applies field-level
bucket-derived policy thresholds to that summary. These helpers are SDK-side
evidence builders; they do not prove anchor parity or turn the retained bucket
path into a complete TierA claim by themselves.

`evaluateFeedBucketTierAEvidence` combines a retained-bucket summary with the
extra evidence TierA requires: source weights, venue/correlation independence,
TWAP divergence, manipulation-cost floor versus accepted notional, liquidity-age
evidence, adapter-computed routeable-depth evidence, oracle-parity report hash,
and anchored mainnet native-only policy. It is still an
off-chain eligibility check; any production TierA claim also needs the
corresponding on-chain/admission proofs and audited adapter depth coverage.

`buildRouteableDepthEvidenceFromRanges` and
`evaluateRouteableDepthEvidence` are the companion fail-closed SDK boundary for
adapter-computed routeable-depth reports. The range builder turns ordered
CLMM/DLMM/book ranges into the side-level evidence TierA consumes, requiring
continuous coverage to the configured target bps, no missing ranges, summed
capital and economic-loss floors versus accepted notional, and minimum
liquidity age. The helper is adapter-neutral and offline: it does not parse
Pyth/Switchboard/Lazer accounts, perform CPIs, load provider accounts, sign, or
send. Live CLMM/DLMM traversal and on-chain admission remain separate audited
adapter work.

`computeTierAAnchorPolicyHash` and `evaluateTierAAnchorPolicy` define the
canonical SDK boundary for the `anchor_policy_hash`: feed id, provider,
provider program/verifier id, provider feed hash, verification level, publisher
count, confidence, publish-age, divergence, and optional native-only exception
hash.
The on-chain Mimir ABI uses neutral `ExternalPrimary` / `ExternalSecondary`
provider codes; the `Pyth` and `Switchboard` SDK names are adapter aliases for
off-chain evidence only. They are not linked into `mimir-program`, and they do
not add a Pyth parser, CPI, account dependency, signature path, or oracle
update requirement to the Solana program. A deployment that does not want those
providers can leave the SDK adapters unused without changing the on-chain
program.

`npm run evidence:onchain-oracle-boundary` writes
`reports/onchain-oracle-boundary-latest.json` after scanning the Mimir program
workspace manifest/lockfile, the oracle program manifest, oracle `src/*.rs`,
and the on-chain boundary test. It fails closed on case-insensitive
Pyth/Switchboard/Lazer markers, hashes every scanned file, and records report
hash `7b84fa333a50e37eb43b41e59ce92d44ab8a07e3a66da9ae28b5b988c1b89b1f`.
It uses no RPC, keypair, signature, send, ProgramData extend, or deploy.

`computeTierAProviderAccountDataHash` and
`evaluateTierAProviderAccountEvidence` add the provider-account evidence
boundary used before accepting an anchor policy off-chain. They compare the
observed provider program/owner, provider feed hash, verification level,
publisher count, publish-slot age, confidence, and divergence against the
structured anchor policy. `parsePythPriceAccountData`,
`buildPythProviderAccountEvidence`, and `fetchPythProviderAccountEvidence` add
the offline/read-only Pyth price-account boundary for owner/executable checks,
aggregate status, publisher count, publish slot, confidence, and account-data
hash evidence. Switchboard/Lazer parsing, live production signer attestations,
and on-chain policy-account admission remain separate adapter responsibilities.

`computeTierAOracleParityReportHash` and
`evaluateTierAOracleParityReport` provide the matching fail-closed SDK boundary
for oracle-parity reports. The canonical hash binds feed id, report slot, Mimir
and reference prices, anchor provider/status/policy, reference feed hash,
confidence/divergence thresholds, quorum counts, and optional native-only
exception hash. The parity evaluator can verify a structured anchor policy, and
`evaluateFeedBucketTierAEvidence` can consume the structured report directly
before comparing the computed hash to the expected parity hash.
`buildTierAOracleParityProofMessage`, `computeTierAOracleParityProofHash`, and
`verifyTierAOracleParityProof` add the SDK-only Ed25519 proof boundary over the
parity report hash, feed id, report slot, signer SPKI key, and signature. This
is an off-chain attestation check only; it does not add provider parsers,
provider accounts, CPIs, or external-oracle dependencies to `mimir-program`.

`npm run evidence:tier-a` writes `reports/tier-a-evidence-latest.json` from a
deterministic offline retained-bucket fixture. It computes a bundle hash over
the bucket-derived summary, required-proof flags, routeable-depth range-evidence
hash, routeable-depth adapter fixture-set hash, manipulation-cost vector hash,
the on-chain oracle-boundary scan hash, side-level routeable-depth evidence,
provider-account evidence, anchor policy hash, oracle-parity report hash, and
final TierA evidence evaluation. The
fixture builds routeable depth through `buildRouteableDepthEvidenceFromRanges`,
reads the local routeable-depth, adapter-fixture, manipulation-cost vector,
provider-account, anchor-policy, oracle-parity, and on-chain oracle-boundary
reports, recomputes their hashes, verifies their shared
range/fixture-set/provider-account/policy/parity/boundary bindings and offline
safety flags, and uses the checked provider-account evidence, anchor policy,
oracle-parity report, and no-external-oracle on-chain boundary in the bundle.
The script does not use RPC, load a keypair, sign, or send; it is an
operational evidence template, not an on-chain admission proof.
Use `buildTierAEvidenceBundleReport` and `computeTierAEvidenceBundleHash` to
produce the same canonical bundle from production-retained bucket summaries and
adapter/provider evidence.

The retired aggregate readiness manifests are not part of the npm surface.
Use the focused mainnet-capable evidence commands listed in `package.json`.

`npm run evidence:governance-actions` writes
`reports/governance-action-coverage-latest.json`. It computes deterministic
action hashes and PDA-bound action headers for all current governance action
target kinds: registry and policy. Feed-level lifecycle/status/update target
kinds were removed from the v0.1 SDK surface because finalized feeds are
immutable. The report pins create/approve instruction tags, data sizes,
account counts, approval mask, threshold, timing, action hash domains, and
aggregate governance action set hash
`76da651fff3cad8e34742be9ebca51ed59a92dbe8eda1a4e46dafef389c19e9b`. It also
mirrors the action lifecycle policy for thresholds `1..3`, second/third signer
approval, duplicate approval, expiry, revision mismatch, unsupported target
kinds, early effective slots, and late expiry. It uses no RPC, keypair,
signature, send, ProgramData extend, or deploy.

`npm run evidence:governance-lifecycle-execution-plan` writes
`reports/governance-lifecycle-execution-plan-latest.json`. It binds the checked
governance-action coverage report and writes the exact offline create/approve
plan for the current registry/policy target kinds: `CreateGovernanceAction` and
`ApproveGovernanceAction` steps, action PDAs, action hashes, tags `33/34`, data
sizes `193/41`, account counts `5/3`, expected approval masks, and required
future send gates. The execution-plan hash is
`f16bc44a08bfb194adc970d1ee707a26a5acc58762273411961e0f0aff55e919`. This
command emits an offline plan only; execution evidence is outside this package
command. It does not use RPC, load a keypair, sign, send, extend ProgramData,
deploy, or add any on-chain provider dependency.

`npm run evidence:routeable-depth` writes
`reports/routeable-depth-latest.json` from a deterministic adapter-neutral
range fixture. It hashes the built range evidence, evaluates the TierA depth
floors, records remaining traversal/admission gates, and uses no RPC, keypair,
signature, send, provider parser, or on-chain oracle dependency.

`npm run evidence:routeable-depth-adapters` writes
`reports/routeable-depth-adapter-fixtures-latest.json` with pinned offline
fixtures for Orca Whirlpool tick-array depth, Raydium CLMM tick-array depth,
and Meteora DLMM lower/active/upper bin-array depth. OpenBook-style book data
can still appear in support-only research reports, but it is not a v0.1
executable adapter. The report derives production-priority fixtures through
`buildRouteableDepthEvidenceFromDecodedLevels`, records per-fixture traversal
hashes, and writes traversal-set hash
`2aa9b6cbc1f637b961d89742e3abd9cbbb28ba41da08871f0ff5aaebaf72b3f2`.
It also exercises the read-only market-account acquisition helper through
mocked `getMultipleAccountsInfo` bundles, validates owner/executable/data-size
guards, records account counts `[8, 7, 7, 5]`, and writes account-bundle-set
hash `cf01425b1c58fb48dae4c43fbcdec57e442754784b7c08c07ee684f6a6f2551c`.
Fixture-set hashing still rejects duplicate fixture ids and duplicate non-null
account graph hashes so one upstream graph cannot be counted through multiple
fixture identities. The ordered coverage matrix, traversal/range binding,
account-bundle binding, and executable-adapter boundary are now checked by the
individual routeable-depth evidence scripts. Bounded Orca Whirlpool
lower/active/upper TickArray, Raydium CLMM lower/active/upper TickArray, and
Meteora lower/active/upper bin-array are executable. The checks fail closed unless the
configured minimum liquidity-age floor remains `64` slots and each fixture's
observed liquidity age stays above that floor. It uses no RPC, keypair,
signature, send, provider parser, or oracle dependency.

`npm run evidence:routeable-depth-production-inputs-template` writes
`reports/routeable-depth-production-inputs-template-latest.json`. It reads the
checked adapter fixture and manipulation-cost vector reports, derives the exact
live-account JSON input contract for the production-priority
Orca/Raydium/Meteora fixtures plus support-only OpenBook, pins the required
owner/data-size/executable guards for `22` production-priority role bindings
plus `5` OpenBook support-only role bindings, and
derives the production calibration skeleton from the current per-fixture
capital/economic-loss floors plus the `64` slot liquidity-age floor. The report
writes input-template hash
`b2ff44fbacc4068f592707c06a48dcd1c4a709afae9c4097a9363030c7618720` and is a
template only: placeholders must be replaced before live acquisition or
production calibration can complete. It uses no RPC, keypair, signature, send,
ProgramData extend, deploy, CPI, provider parser, Pyth, Switchboard, Lazer, or
on-chain provider dependency.

`npm run evidence:routeable-depth-live-acquisition` writes
`reports/routeable-depth-live-acquisition-latest.json`. By default it is an
offline plan-only report: it reads the checked adapter fixture report, derives
the live account request blueprint for each fixture id and role, binds
owner/data-size guards, records Orca/Raydium/Meteora as
`productionPriorityFixtureIds`, records OpenBook as `supportOnlyFixtureIds`,
binds the production-input template hash
`b2ff44fbacc4068f592707c06a48dcd1c4a709afae9c4097a9363030c7618720`, writes
acquisition hash `85de6250cede110b79282e9a0924c1746ed3dee88ea18a8dd1e3fadaa7eb7d1b`,
production-priority live-acquisition request hash
`99d804268fbd3a5fb5d04e286dec5e8666bb676c4aa85e12d511d6f935b07bbe`,
production-priority live-accounts config-template hash
`a3e0a4c47d4a4c20b4a852ad73bd28bd3053d5f944845b46d8be7deeadbb7469`,
and records `requiredProductionPriorityLiveAccountCount = 22`,
`requiredSupportOnlyLiveAccountCount = 5`, and
`productionPriorityLiveAccountAcquisitionComplete = false` until production-priority
live account config is supplied. Mainnet-target runs now fail closed unless
`MIMIR_ROUTEABLE_DEPTH_TARGET_PROGRAM_ID` is provided explicitly, and any live
RPC fetch must pass cluster genesis validation through
`MIMIR_ROUTEABLE_DEPTH_LIVE_RPC_URL`. The current checked mainnet target still
blocks on the missing
production-priority `source-config` role because the expected owner program
`By89yKDgx3aQCrb4vxW9Qirw6vrhhUQewWLumkWCmwUm` does not exist on mainnet. This
is read-only/offline evidence only: it never loads keypairs, signs, sends,
extends ProgramData, deploys, performs CPI, or adds an on-chain provider
dependency.

`npm run evidence:routeable-depth-production-calibration` writes
`reports/routeable-depth-production-calibration-latest.json`. It reads the
checked adapter fixture, production-input template, live-acquisition, and
manipulation-cost vector reports, then optionally validates per-fixture
production floors from
`MIMIR_ROUTEABLE_DEPTH_CALIBRATION_JSON`. The checked default deliberately
leaves `productionPriorityLiquidityCalibrationComplete = false`: calibration
hash
`a64c94c2ba73af45156f0966331c95be683eed42fb79edfe2641dc8ac907236e`,
production-priority calibration request hash
`3f5f1935ebd8efd38c4ab73ce3ddd42a68d10792d7eeb8a8d4988c5561f3afe8`,
production-priority calibration config-template hash
`a194d7b12cb3885a6d30c12d88c786b083255f842522a017e5f9949f10792a03`,
complete template binding, no production-priority live account acquisition, no
configured production floors, and
`productionPriorityLiquidityCalibrationComplete = false` until every
production-priority fixture has production liquidity-age, capital,
economic-loss, and observation-window inputs.
It uses no RPC, keypair, signature, send, ProgramData extend, deploy, CPI,
provider parser, or on-chain provider dependency.

`npm run evidence:routeable-depth-production-readiness` writes
`reports/routeable-depth-production-readiness-latest.json`. It reads the checked
adapter fixture, live-acquisition, and production-calibration reports, pins the
fixture-set/traversal/account-bundle/live-acquisition/calibration hashes,
verifies the required Orca/Raydium/Meteora production-priority fixture ids plus
the support-only OpenBook fixture and account counts, writes readiness hash
`01141c3be739e2e29703b3164853965bd0cd6a417ac5df3934e71fdd937b917b`, and records
`productionReady = false` until production-priority read-only live account
acquisition, production-priority min-liquidity-age and economic-loss-floor
calibration, and calibrated live routeable-depth evidence binding into TierA
admission are complete. Executable
on-chain routeable-depth adapter coverage is already complete at `3/3` active
adapters. OpenBook support remains
support-only and still requires live trade-flow proof, positive live turnover
proof, two-sided depth proof, liquidity-age calibration, and
manipulation-cost/economic-loss calibration before it can be treated as
production-priority. The
report records
Orca/Raydium/Meteora as production-priority fixture ids and OpenBook as
support-only until those five conditions all clear. The current checked target
already binds the explicit mainnet program id and real
Orca/Raydium/Meteora DEX role expectations, but `productionReady` remains false
because the expected `source-config` owner
program `By89yKDgx3aQCrb4vxW9Qirw6vrhhUQewWLumkWCmwUm` is absent on mainnet, so
the production-priority role set cannot be completed honestly. It
uses no RPC, keypair, signature, send, provider parser, CPI, or on-chain oracle
dependency.

`npm run evidence:manipulation-cost-vector` writes
`reports/manipulation-cost-vector-latest.json` from the local
routeable-depth adapter fixture report. It evaluates the ordered source weights,
venue/correlation independence, per-group weight caps, fixture hashes, and
weighted economic-loss floor against accepted notional. It rejects duplicate
non-null fixture hashes across distinct source ids so a single routeable-depth
fixture cannot be counted twice under different source identities. It is
SDK/off-chain evidence only. The manipulation-cost report pins the current
four-source vector to 25% weight per fixture, four independent
venue/correlation groups, and weighted economic-loss floor `117250` versus the
required `100000`. It uses
no RPC, keypair, signature, send, provider parser, Pyth, Switchboard, Lazer,
CPI, or on-chain oracle dependency.

`npm run evidence:provider-account` writes
`reports/provider-account-evidence-latest.json` from a deterministic SDK-only
provider account fixture. It records the raw account bytes as hex, recomputes
`MIMIR_PROVIDER_ACCOUNT_DATA_V1`, builds provider-account evidence and the
matching anchor policy, and evaluates publisher count, publish-slot age,
confidence, divergence, owner/program, feed hash, and account-data hash gates.
It uses no RPC, keypair, signature, send, CPI, or on-chain parser; the Pyth
fixture parser remains an SDK/off-chain adapter boundary only and is not linked
into the Pinocchio oracle program.

`npm run evidence:provider-account-live-config-template` writes
`reports/provider-account-live-config-template-latest.json`. It hash-binds the
JSON contract required before live provider acquisition: selected Pyth
`PriceUpdateV2` push-feed account, expected receiver owner program, feed id,
divergence input, commitment, and anchor-policy thresholds. The checked template
hash is
`29fe96186d1149d8ef8b6ae434b4d3bacc3dd0dec21899a9210413a03e73b19b`; it is
SDK/off-chain only, fetches no RPC by default, and records no on-chain provider
account, CPI, parser, signature verifier, or Pyth/Switchboard/Lazer dependency.

`npm run evidence:provider-account-live-acquisition` writes
`reports/provider-account-live-acquisition-latest.json`. The checked report is a
read-only mainnet SOL/USD `PriceUpdateV2` acquisition using
`reports/provider-account-live-config-mainnet-sol-usd.json`: acquisition hash
`d54953d40791702e00bd8823c69149a0b7456360ed6ba4666438513a7df8a18e`,
live-acquisition request hash
`a09422ad47c2fd2a8e8c7fa986d39f5769fb14e5b1d2f323285046d158f4df5d`,
provider boundary policy hash
`1e308eb2b50950d9a10aede968993a5ae3ae95fe7752b1c4534dbc1cd52e518c`,
complete request blueprint, live-config template hash
`29fe96186d1149d8ef8b6ae434b4d3bacc3dd0dec21899a9210413a03e73b19b`, and
`liveProviderAccountAcquisitionComplete = true`. The script validates the owner,
executable flag, data layout, feed id, Full verification sentinel, confidence,
posted-slot age, and configured thresholds while reducing the live account to
Mimir hashes/policy before admission. The boundary policy requires provider
account parsing to remain `sdk-offchain-only` and records
`onchainProviderAccountRequired = false`,
`onchainProviderCpiRequired = false`, and
`onchainProviderSignatureVerifierRequired = false`. It never loads keypairs,
signs, sends, extends ProgramData, deploys, performs CPI, or adds
Pyth/Switchboard/Lazer dependencies to `mimir-program`.

`npm run evidence:onchain-oracle-boundary` writes
`reports/onchain-oracle-boundary-latest.json` and pins the separate
on-chain-program scan: 13 Mimir program files,
zero denied Pyth/Switchboard/Lazer markers, no RPC, no keypair, no signature,
no send, no ProgramData extend, and no deploy.

`npm run evidence:anchor-policy` writes
`reports/anchor-policy-latest.json` from the local provider-account evidence
report. It recomputes `MIMIR_ANCHOR_POLICY_V1`, verifies the policy/feed binding
and publisher-count floor, and records the remaining live provider proof and
on-chain policy-account admission gates. It uses no RPC, keypair, signature,
send, CPI, live provider fetch, or on-chain policy account dependency.

`npm run evidence:oracle-parity` writes
`reports/oracle-parity-latest.json` from the deterministic retained-bucket
fixture and the local anchor-policy report. It recomputes the
anchor-policy hash, canonical oracle-parity report hash, source/venue/
correlation quorum checks, report age, anchor confidence, and Mimir/reference
price divergence, then verifies a deterministic local Ed25519 fixture
signature over the parity report hash. It uses no RPC, Solana keypair,
transaction signature, send, CPI, live provider fetch, or on-chain oracle
dependency.

`npm run evidence:oracle-parity-production-attestation` writes
`reports/oracle-parity-production-attestation-latest.json`. The checked report
is still plan-only for signer approval and verifies no signature: attestation
hash `9b5b42e0db9239fac054a7330c99681d64ceb5822ad89880814f1d2632111543`,
production signer input-template hash
`c64610183123e018d0fdf5ad79f62190582079d961632ec2949a2a894ffb42b1`,
production signer request hash
`0ef43b6f9637ada93d1ca4bd5365b3d368d0d9266b872002349ea5dc5f0a5ce9`, signer
approval boundary policy hash
`08b42661a5be7c48c8c8aeb2d402549ce7db1705725b266ff6286651ab0d6997`, bound
oracle-parity report hash
`e5152d9fc504a3c78ab730a28ace5e7088571f513994ec9399e742decbc0fed9`, bound
provider live-acquisition hash
`d54953d40791702e00bd8823c69149a0b7456360ed6ba4666438513a7df8a18e`, and
`productionOracleParityAttestationComplete = false`. The live-provider blocker is
closed; the remaining blockers are supplying the approved signer set, providing
the approved signer public-key hash, binding that approved signer hash through
`MIMIR_ORACLE_PARITY_APPROVED_SIGNERS_JSON`, and supplying the production
Ed25519 attestation. With
`MIMIR_ORACLE_PARITY_PRODUCTION_ATTESTATION_JSON` plus the separate
`MIMIR_ORACLE_PARITY_APPROVED_SIGNERS_JSON`, the same script verifies a supplied
Ed25519 signature against a signer hash from the approved signer set and the
bound parity proof message. The report now emits the exact JSON input templates
for both files and hashes them before the approval request is accepted. The
boundary policy requires SDK/off-chain verification of supplied signatures only,
and the attestation JSON cannot self-approve its signer.
It never creates signatures, loads keypairs, signs, sends, performs CPI, extends
ProgramData, deploys, parses provider accounts on-chain, or adds
Pyth/Switchboard/Lazer/provider dependencies to `mimir-program`.

`npm run evidence:oracle-admission-production-inputs-template` writes
`reports/oracle-admission-production-inputs-template-latest.json`. It binds the
exact production `UpsertOracleAdmission` input template from checked local
Mimir hashes only: feed id, oracle-parity report/proof hashes, TierA evidence
bundle hash, signer pubkey hash, signer input-template hash, provider live
acquisition hash, and on-chain oracle-boundary hash. The checked default hash is
`f3f8d4c4a4dae9e03815a1374091b8b4c72f223642ebd0739f79a5769ce143b6` with
request-template hash
`5848268753d1fe07013bc15356c125d2f154348f90779319d5757f1db608f00d`.
Its remaining gates are now exact: bind the read-only live registry epoch,
feed-config revision, sourcing-plan hash, and current oracle-admission
revision; complete approved production oracle-parity signer attestation
verification; and execute `UpsertOracleAdmission` only after mainnet post-upgrade
readiness. Provider live
acquisition is already bound as reduced Mimir hashes. The report uses no RPC,
keypair, signature, send, CPI, ProgramData
extend, deploy, on-chain provider account, parser, CPI, signature verifier, or
Pyth/Switchboard/Lazer dependency.

`npm run evidence:oracle-admission-live-state-acquisition` writes
`reports/oracle-admission-live-state-acquisition-latest.json`. The checked
report accepts a read-only mainnet configuration: live-state acquisition hash
`c3c44f74f0af2fde382c606b1d82ad6b1efc22548d4d60d98cfa8c0d7a1cac63`, request
hash `e3078254aca86655bf16b08f9f0ed2964e72a6b25a72e4b3ad38c4816bcf7b25`,
and live-state boundary policy hash
`25d35c018bb190f0a6aac118154620ef424a5ca1ac309395d73deda929fe3dbd`.
The script validates the RPC cluster/genesis and records the resolved cluster.
Accounts are fetched and structural state is bound, but completion remains
false because the selected live registry/feed-config/sourcing-plan set is still
risk tier 1 rather than Tier A, and both the live feed-config and live
sourcing-plan carry feed-id and anchor-policy-hash commitments that differ from
the expected OracleAdmission binding. It never
loads keypairs, signs, sends, extends ProgramData, deploys, performs CPI,
parses provider accounts on-chain, or adds Pyth/Switchboard/Lazer dependencies
to `mimir-program`.

The historical oracle-admission live-state alignment report has been retired.
For v0.1, a finalized feed is not patched in place to satisfy a new admission
policy. If the registry/config/plan bindings do not match the intended
OracleAdmission input, the correct path is to create a new feed id with the
desired immutable bindings, then produce admission evidence for that feed. The
retired alignment scripts are not part of the SDK command surface.

`npm run keeper:runbook` writes `reports/bucket-keeper-runbook-latest.json`.
The report is plan-only: it builds the keeper cadence, instruction batch shape,
telemetry, health/SLO alerts, and operational runbook steps without signing or
sending. Configure it with `MIMIR_KEEPER_*` environment variables such as
`MIMIR_KEEPER_CURRENT_SLOT`, `MIMIR_KEEPER_LAST_CONTIGUOUS_FEED_BUCKET_START_SLOT`,
`MIMIR_KEEPER_LAST_TWAP_END_BUCKET_START_SLOT`, and
`MIMIR_KEEPER_EXPECTED_TWAP_REVISION`.

## Verified Consumer Composition

`createMimirRefreshReadConsumerInstructions` builds the canonical client-side
sequence for integrating Mimir with another Solana program:

```ts
const instructions = createMimirRefreshReadConsumerInstructions({
  preReadInstructions: [refreshIx],
  snapshot,
  feedConfig,
  registry,
  sourcingPlan,
  feedTwap,
  policy: {
    ...policy,
    expectedSnapshotRevision,
    expectedTwapRevision,
  },
  consumerInstruction,
});
```

The returned order is `preReadInstructions -> consumer`. By default the helper
requires an exact snapshot revision, requires an exact TWAP revision when
`RequireLiveTwapState` is set, requires the consumer instruction to read the
verified `FeedSnapshot`, and rejects consumer instructions that write verified
oracle accounts. The helper also requires a validated Mimir refresh branch that
targets the referenced snapshot state; it does not degrade into a consumer-only
or arbitrary preread path. Accepted shapes include the fused
`RefreshFeedTwapFromRingsAndSnapshot` path, the split
`RefreshFeedTwapFromRings|RefreshFeedTwapFromBuckets -> RefreshSnapshotFromTwap`
path, and the raw source-ring refresh prefix followed by fused snapshot publish.
This gives downstream programs a safe same-transaction guard without weakening
Mimir account checks.
