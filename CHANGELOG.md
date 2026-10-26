# Changelog

## 0.5.0-v1.14.10-autoparams.2

- Classic auto `maxSourceActivityAgeSlots` = 65,535, the u16 maximum (was 60 s × 1.25 at the measured slot): a quiet pool is never refused for activity age. The snapshot age stays 60 s × 1.25 at the measured slot; an index's component age still covers every child's activity age.

## 0.5.0-v1.14.10-autoparams.1

- `autoRaiseMaxBps` = the program maximum, 10,000: every pool the program can admit is sealed with its headroom (DLMM bin step 400 → 500, an Orca splash pool → 10,000); only a floor no legal cap admits is refused.
- `prepareMimirV1ClassicCreation({ auto: { observe } })`: observations (price, cross-pool dispersion) from the preparer's own coherent read, no extra RPC call; `auto.observedPrice`; the result carries `widenedBy`.

## 0.5.0-v1.14.10-autoparams

- Auto creation parameters (`mimirAutoClassicPolicy`, `mimirAutoCompositePolicy`, `prepareMimirV1ClassicCreation({ auto })`): caps from the selected rows' program-fixed floors and observed samples with the `MIMIR_PARAM_MARGINS` headrooms, ages from the measured slot duration (`mimirMeasureSlotMs`), coverage and depth floor from the same table; `overrides` checked against `MIMIR_PARAM_BOUNDS`.
- Owner maximum `autoRaiseMaxBps` 300: the geometry headroom stops there and a row above it is refused unless overridden; windowed rows clamp(1.5 × p99, max(100, floor + 50), 500); `mimirAutoPriceExponent` from an observed price.
- `assertMimirPriceable` runs before any V1 Classic or composite transaction is built and throws `MimirBetaUnpriceableError` (`FEED_UNPRICEABLE`) or `MimirBetaCompositeQualityError` naming row, value, cap and parameter. `planMimirV1CompositeCreationFromFeeds` requires `quality` (`mimirV1CompositeParamRows`).
- Token-2022 family refusal carried from the `appsolwait.1` app patch: `MimirBetaPoolIneligibleError` reason `TOKEN_2022_FAMILY_UNSUPPORTED`, discovery `exclusionReason`, `explainMimirBetaTokenRefusal` copy.

## 0.5.0-v1.14.9

- V1 DLMM refresh appends the canonical neighbour bin arrays on demand; CLMM depth window aligned to 50 ticks.
- V1 mirrors the program's native lag confidence envelope; sampled refreshes are scheduled at `nextEligibleUnixTs`.

## 0.5.0-v1.14.8

- V1 refresh exposes authenticated DLMM active-array drift diagnosis (Custom 3). Readiness rebuilds a proven stale vector once with a fresh blockhash; structural and unrelated failures stay hard. No extra instruction accounts, bytes or on-chain CU; diagnosis reads only on failure.

## 0.5.0-v1.14.7

- `mimirV1RefreshComputeUnitLimit`: 40k + 150k per row (was 120k), capped at 1.4M, so the hint covers 1.15x the main9g measured maxima (1 row 161,879 CPMM near-max history; 6 rows 302,730).

## 0.5.0-v1.14.6

- `prepareMimirV1ClassicRefresh` and `prepareMimirV1CompositeRefresh` return `MimirV1PreparedRefreshResult` (`MimirV1PreparedRefresh` with a required `unavailableRows`): direct readers written against v1.14.4 compile unchanged, while `unavailableRows` stays optional on `MimirV1PreparedRefresh` for other producers. No runtime change.

## 0.5.0-v1.14.5

- V1 existing-feed refresh: an authenticated auxiliary in an unsupported schema (canonical address, venue owner) is venue-unavailable like main9c: a Raydium CLMM or CPMM observation discriminator, a Raydium CLMM tick-array discriminator, and a DLMM bin-array discriminator, declared version outside 1..=3 or nonzero padding (including arrays discovery accepted and routeable neighbours). The row keeps its vector and is reported in `unavailableRows` as `venue-schema` with the `ring_takes_not_ready` stamp. A wrong owner, a substituted identity or a missing required account still refuses.
- V1 refresh, unsupported primary with stored roles: the sealed membership tuples (address, owner, executable) and the required vaults (token-program owner; SPL token-account length beside a same-length DAMM v2 pool) are checked first; an invalid one refuses instead of planning a `venue-schema` row.
- Orca adaptive Oracle admission is CREATE-only: existing-feed rediscovery (`existingFeed` discovery/capture option) neither plans, reads nor requires the Oracle; CREATE stays strict.
- `MimirV1PreparedRefresh.unavailableRows` is optional on the exported type (source compatible with existing producers); the preparers still return it.

## 0.5.0-v1.14.4

- V1 Classic refresh: `mode: "sample"` is refused with `INVALID_ARGUMENT` when no row is sample-eligible (S = 0, min_sources ≥ N, no temporal module): the feed requires publish.
- Orca adaptive CREATE witness: an `orca-oracle` capture role for adaptive primaries (canonical Oracle PDA, envelope, discriminator, embedded pool, `trade_enable_timestamp` ≤ the authentic Clock; a future enablement is POOL_INELIGIBLE) and an optional CREATE-only `orcaAdmissionOracles` meta tail after the source groups, before the SOL feed, Instructions sysvar and allowance. Legacy pools and refresh are unchanged.
- Converter activity: the trade slot is proven only by verified DEX transaction slots; the seconds-to-slots age estimate is removed.
- DLMM direct refresh: an absent planned non-active bin-array PDA is admitted (the direct vector never reads it); the active array and routeable neighbours stay required.
- V1 existing-feed refresh mirrors main9c's venue-unavailable rows (program error 130 `VenueSourceUnavailable`, never terminal at refresh): a venue-disabled status (CPMM/CLMM swap-disabled bit, AMM v4 status outside {1,6}, DLMM or DAMM v2 non-enabled, PumpSwap GlobalConfig buy/sell or unknown disable flags) plans the same vector; an authenticated primary in an unsupported allocation/discriminator plans its stored static roles where they are the whole vector (full-membership tuples, DAMM v2 spot). `MimirV1PreparedRefresh.unavailableRows` reports each such row and its stamp (NOT_READY on a CLMM/CPMM/DLMM ring that is not point-only, else PAUSED). Creation stays strict.
- V1 CREATE_COMPOSITE data refuses quantities and an exponent that admit no representable price (`mimirV1CompositeMantissaDomainFeasible`, program InvalidExponent). Prediction docs: SCALE_UNREPRESENTABLE rows, conversions and composite contributions carry.
- Creation defaults: an omitted or `null` CPMM recipe resolves to economic spot (V1 Classic, simple feed, inline composite child and existing component). Native-bounded, DUAL, current-point and interval recipes stay explicit; AMM v4 and PumpSwap keep their current-point resolution; converters stay native-only.

## 0.5.0-v1.14.3

- A Degraded carry keeps a priced predecessor's price under any defined condition, including `MIMIR_NO_PRICE_CLASS` (0x0488) and a retained component window expiry: decoders and validators accept Degraded WITH_PRICE with any `MIMIR_V1_COND_MASK` bits; the Classic and composite predictors keep the price. NO_PRICE stays for never-priced images; undefined bits stay refused.
- The display/publication composite decoder (`decodeCompositePublication`, `decodeMimirBrowserCompositePublication`) reads every Degraded CSP main9 reads: any `MIMIR_V1_COND_MASK` condition, any nonzero conditioned-rows bitmap, `valid_until` 0 or below the publication slot, and the never-priced image; the V1 CSP validator accepts any nonzero conditioned-rows bitmap.
- The beta composite below-floor outcome ages only a Degraded CSP's publication clock, not its carried price clocks.
- `mimirV1PriceClocks(account, contextSlot)`: the held price's own clocks (Classic @116/@124, composite @120/@136/@144), age and expiry; null for NO_PRICE.
- Capture: CLMM dust liquidity whose 50 bps depth rounds to 0, and a DAMM v2 pool with zero liquidity, are depth 0 with `DEPTH_BELOW_FLOOR` instead of POOL_INELIGIBLE.
- CLMM edge arrays (Orca, Raydium): a window neighbour outside the venue tick domain must be its exact absent PDA (System, empty, non-executable); a real array there, or an out-of-domain active array, is refused. A 50 bps interval outside [-443636, 443636] is depth 0 with `DEPTH_BELOW_FLOOR`; an unrepresentable CLMM range price is `SCALE_UNREPRESENTABLE`; zero minimum liquidity on CLMM/CPMM/DAMM v2 is `DEPTH_BELOW_FLOOR` instead of POOL_INELIGIBLE. Refresh metas are unchanged.
- Program error 129 `PriceUnrepresentable`.

## 0.5.0-v1.14.2

- Orca Whirlpool and Raydium CLMM capture with zero current liquidity still validate both crossing walks: negative or overflowing tick state is POOL_INELIGIBLE, not depth 0.

## 0.5.0-v1.14.1

- Orca Whirlpool capture and live refresh accept a canonical uninitialized (System-owned, empty) lower/active/upper tick array as zero tick liquidity deltas, as for Raydium CLMM; the three L/A/U metas are unchanged.
- Orca Whirlpool and Raydium CLMM capture treat a coherent zero-liquidity window (a crossing that exhausts liquidity, or zero current liquidity) as depth 0 with `DEPTH_BELOW_FLOOR`, instead of POOL_INELIGIBLE; negative, overflowing or inconsistent tick state is still rejected across the whole window.

## 0.5.0-v1.14

- V1 CREATE_COMPOSITE (tag 95 single/seal) signs `u64 expected_admin_config_revision` at [74..82) (`82 + 17N` B); the composite planners take the priced AdminConfig as `admin` and write its `configRevision`; a mismatch is CreationAmountMismatch (99).

## 0.5.0-v1.11

- `prepareMimirV1ClassicCreation` with supplied `rows` no longer infers current-point from the AMMv4/PumpSwap pool family; supplied sampled rows keep source flags 0.

## 0.5.0-v1.10

- V1 CREATE_CLASSIC / CREATE_COMPOSITE receipts are bound to the created feed, feed_id and ticker (rebinding is `RECEIPT_MISMATCH`).

## 0.5.0-v1.7

- V1 CREATE_CLASSIC / CREATE_COMPOSITE receipts authenticate as one-signer terminal steps (payer only, no identity asset).

## 0.5.0-v1.6

- `createUpsertAdminConfigV1Instruction`: a change of the @89 flags alone (e.g. opening creation 0x01 → 0x03) is no longer
  rejected as `AdminConfigNoOp` when the current header is supplied.
- `buildMimirV1CloseFeedInstruction` takes an optional `treasury`, appended last, for closes whose creator is undeliverable.
- `MIMIR_ERROR_NAMES` covers the V1 program errors 95-128.

## 0.5.0-v1.5

- CREATE_COMPOSITE with converter rows: `planMimirV1CompositeCreationFromFeeds` takes the decoded children (ascending feed_id) and the
  SOL feed (`findMimirV1SolFeedPda(programId, quote)`); a SOL-quoted child sets `s` = the SOL feed's n, appends the SOL feed meta after
  the children, and the SOL feed may itself be a component. `mimirV1CompositeShape` returns `s`, the SOL feed meta and the exact
  account length (LAYOUT_V1_COMPOSITE B7: + 1,797 + 944·s + the SOL feed's memberships; CPMM non-DUAL children as the derived
  component spot row), so BEGIN/GROW/SEAL sizes are exact. `deriveMimirV1CompositeFeedIdFromFeeds` derives the feed_id, which with
  a SOL-quoted child includes the converter source (the SOL feed's row-0 SourceConfig address), as on chain.
- The `./v1` entry is browser-safe: the refresh preparers (`prepareMimirV1ClassicRefresh`, `prepareMimirV1CompositeRefresh`,
  `mimirV1RowVectors`) load `@solana/web3.js` lazily on first call; `./v1/refresh` exports them directly. The build fails if the
  eager `./v1` graph reaches web3.js or a Node builtin.

## 0.5.0-v1.4

- CREATE_CLASSIC: a PumpSwap row appends its boost vault (`ATA(find(["boost_vault", pool], PumpSwap), quote mint)`, the v1 tag78
  8th account) right after its vector accounts; `MimirV1ClassicDefinitionResult.boostVaults` lists it per row. Byte parity with the
  program `usdc_pumpswap_sampled` vector (data and metas).
- A DEX upgrade on the same program id no longer blocks a source: executable-generation checks keep the program id, the ProgramData
  address and loader shape, and drop the deployment-slot pin (Orca, CPMM, DLMM, DAMM, AMM v4, PumpSwap). The CPMM quiet context hash
  drops the slot bytes and the mixed DAMM anchor-slot floor is gone, as on chain.

## 0.5.0-v1.3

- V1 refresh preparers: `prepareMimirV1ClassicRefresh(connection, feed, opts)` (tag89) and `prepareMimirV1CompositeRefresh(connection,
  composite, payer, opts)` (tag87) read the one V1 account (composite: + AdminConfig for the fee cap and treasury), rebuild every row's
  vector (primary/component, then converter) from its sealed source image (exact pool rediscovery, live tick/bin arrays, native and
  temporal tails, generation pins; full-membership prefixes checked against the sealed tuples) and return the instruction, a
  compute-unit limit (`mimirV1RefreshComputeUnitLimit`) and the read slot. `mode: "sample"` signs a sample-only refresh.
- `mimirV1RowVectors` exposes the per-row vectors on their own.

## 0.5.0-v1.2

- V1 CREATE_CLASSIC definition producer: `buildMimirV1ClassicDefinition` (V0 feed image, plan image, descriptors, source images as the v1
  lifecycle built them on chain, would-be v0 PDAs and canonical bumps under the V1 program id), `planMimirV1ClassicCreationFromPools`
  (definition → SINGLE or BEGIN/GROW/SEAL tx, ticker tariff) and the RPC preparer `prepareMimirV1ClassicCreation`.

## 0.5.0-v1.1

- V1 release candidate: `@quantulabs/mimir-sdk/v1` subpath (also `MimirV1`) with V1 decoders, discovery, consumer pin, live-rent cost, builders, tx measure and creation planner for program `hMuPDstPQEb5uaYc6d5N18Rz4srL1Bewc5fYibMimiR`.

## 0.4.0-onetx.106

- Plan sessions serve a multi-account read from the caller's prefetched accounts and the learned batch only when every key is
  served at one slot, the read carries the session commitment (explicitly, or no config) and no other option, and no
  `minContextSlot` is above that slot; any other read stays live as before. Sysvars are served only from the prefetched set at its
  newest slot, and Clock only when it is an authentic Clock of that slot.
- Classic creation (and inline composite `createClassic`) refuses an explicit `temporalMode: "current-point"` with `INVALID_ARGUMENT`
  when no selected source supports it (only AMM v4, PumpSwap and current-point DLMM rows do), instead of silently creating a sampled feed.

## 0.4.0-onetx.105

- `verifyMimirConsumerBudgetContractV1` (and so `preflightMimirConsumerAdmissionV1`) no longer requires the consumer budget contract to be listed in the manifest's `consumerBudgets`. The contract is still bound by its hash pin (`contract_sha256` and the caller's pinned sha both equal the payload hash), the verified deployment's genesis and program id, the schema, the limits and the cell domains. `verifyMimirAbi1Capability`'s optional `consumerContractSha256` check is unchanged.

## 0.4.0-onetx.104

- Caller prefix isolation is message-wide: the runtime gives every account the union of its roles across the message, so a prefix may not reference a core signer in any role, may not write an account the core references, and may reference an account the core writes only read-only and only if it is the authority, the declared funding token account or a burn mint. The funding account's lamports must be unchanged and each burn mint's simulated transition must be exactly the core burn.
- New `MimirBetaCallerPrefixError` reasons: `authority-account` (a prefix-only account whose data names the authority changes other than as a token balance with an unchanged state byte, for example a lamport withdrawal, a reassigned record or a closed token account) and `funding-from-authority` (with `coversBurn`, another authority balance of the burn mint decreases). Reconciliation conflicts when a landed `coversBurn` credit decreases another authority balance of the burn mint.
- `stepIntentHash` binds the whole `review.callerPrefix`, `tokenDeltas` included. `mimirBetaCallerPrefixViolationV1` is no longer exported.
- Limit: `tokenDeltas` and the owner, delegate and close-authority checks come from the simulation and are not reconciled against the landed transaction; the on-chain bound on prefix effects is the wallet guard on the declared accounts (`mimirBetaReviewWalletGuardAccountsV1`).
- Without `callerPrefix` every review hash, message and reconciliation verdict is unchanged.

## 0.4.0-onetx.103

- Caller prefix (Classic only): `prepareMimirBetaSimpleFeed` / `client.prepareSimpleFeed` take an optional `callerPrefix` (`MimirBetaCallerPrefix`: `instructions`, `funding?: { tokenAccount, minimumCreditRaw, coversBurn? }`, `guardTokenAccounts?`, `maxAuthorityDebitLamports`) compiled ahead of the `classic:activate` core in one atomic Transaction v1; the packet gate is unchanged (`TRANSACTION_TOO_LARGE`). Prefix signers must be the authority alone; the Mimir, ComputeBudget and Lighthouse programs may not appear in it; among the accounts the core references it may write only the authority and the funding token account (message-wide from 0.4.0-onetx.104), which must be the step's burn source and exist before the transaction. Funding gates and the burn pre-check count `balance + minimumCreditRaw`; `coversBurn` requires `minimumCreditRaw >= burn` and satisfies `fullCollateralPurchase`. Every refusal is a typed `MimirBetaCallerPrefixError` (`CALLER_PREFIX_REFUSED`, `reason`) so the caller can keep its separate transaction. Composite inputs refuse `callerPrefix`.
- Review: prefix-only writable accounts get a `caller-prefix` expected write (baseline fingerprint and simulated lamport delta, no exact postcondition) and the burn proof index counts the prefix. `review.callerPrefix` carries `instructionCount`, `funding`, `guardTokenAccounts` and `maxAuthorityDebitLamports` (also bound into `stepIntentHash`) plus the simulated `tokenDeltas` of the authority-owned token accounts the prefix writes. The exact simulation must show the declared credit, a prefix authority debit within the bound, declared token accounts owned by the authority, and no owner, delegate or close-authority change on an authority token account.
- Reconciliation: prefix-only lamport and token deltas are allowed; a funded burn source needs `post - pre + burn >= minimumCreditRaw` (the BurnChecked CPI stays exact); the authority delta must be at least `-(core debit + maxAuthorityDebitLamports) - fee`; every other account stays exact; failure rollback is unchanged.
- Terminal instruction counts cover core instructions only and the fused-tail 87/88 scans read only Mimir-program instructions. `mimirBetaReviewWalletGuardAccountsV1(review)` gives the guard targets: the burn source, or for a prefixed review the declared set of it and `guardTokenAccounts`; review, receipt and reconciliation admission use it. Without `callerPrefix` every review hash, message and reconciliation verdict is unchanged.

## 0.4.0-onetx.102

- Wallet guard admission: `collateralTokenAccount` on `isMimirBetaWalletRewriteV1`, `mimirBetaReviewedToWalletInstructionIndexesV1`, `admitMimirBetaWalletSignedTransactionV1`, `admitMimirBetaWalletSignedBatchV1` and `verifyMimirBetaWalletSignedTransactionV1` also accepts `{ tokenAccounts }` (`MimirBetaWalletGuardAccountsV1`). The declared form admits, under any signer count, one payer assertion followed by token-account assertions (`Owner == payer`), each on a distinct declared account that is a writable non-signer key of the reviewed message. A one-signer review can now be admitted with a wallet's payer + token-account guard tail. The single-address form is unchanged.

## 0.4.0-onetx.101

- `evaluateMimirBetaConverterLegs`: the native age is converted with the epoch's measured slots per Clock second, read from the Clock and EpochSchedule sysvars in the same cohort `getMultipleAccounts`, instead of a fixed 400 ms. Without an authentic EpochSchedule the transaction proof decides. After a newer-proof re-read, legs already proven natively keep their verdict.

## 0.4.0-onetx.100

- `evaluateMimirBetaConverterLegs`: a ready native observation whose age, rounded up to 400 ms slots, is within `maxActivityAgeSlots` proves the recent pool trade with no transaction-history RPC. The 25-signature proof runs only for a ready leg whose observation is older, after the cohort read. `lastActivitySlot` / `activityAgeSlots` / `headroomSlots` then come from that rounded age. `native-not-ready` and `recipe-unsupported` are unchanged.

## 0.4.0-onetx.99

- Composite journey: an existing Classic tuple under another identity is refused (`RECONCILIATION_CONFLICT`) before any child is prepared, instead of being reused.
- Composite journey: a root that fits only with a new DLMM feed created native visible fails closed (`TRANSACTION_TOO_LARGE`) before any child is prepared.

## 0.4.0-onetx.98

- Composite journey funding estimate: each identity probe checks the payer debit against its own group's lamport deltas; the identity reserve is still the sum over groups. Journeys with 2+ new components no longer fail with `SIMULATION_FAILED`.

## 0.4.0-onetx.97

- `prepareMimirBetaCompositeFeedJourney` / `client.prepareCompositeFeedJourney(args, rpc)`: an explicitly multi-transaction Composite creation. Each missing one-pool Classic is its own atomic `classic:activate` (identity + proposal + source + tag 80, two signers) with its own draft and receipts; the Composite is then prepared from live existing references only. An existing canonical child is reused, never recreated. Returns one next operation (or the preparable child group with `reviewMode: "child-batch"`), the parent intent hash, per-operation state and every remaining packet. Funding is one aggregate `MimirBetaCollateralRequiredError` (`draftHash` = intent hash, `compositeJourney` preview). `preparationCommitment: "processed"` chains a landed child provisionally (raw error-aware status, processed reads/simulation at its slot floor, recheck after simulation); completion still needs finalized receipts. The single-transaction packet policy is unchanged: `prepareCompositeFeed` still refuses an oversize inline packet.
- `admitMimirBetaWalletSignedTransactionV1` admits a wallet-only returned wire (exact rewrite/guard predicate, caps, ordered signers, wallet signature) with every local slot still empty and signs nothing; `admitMimirBetaWalletSignedBatchV1` admits an ordered wallet batch all-or-nothing against its own reviews and collateral accounts.

## 0.4.0-onetx.94

- Raydium CLMM sqrt price and tick are validated with Raydium's own tick math; a zero-for-one crossing that ends exactly on an initialized tick is no longer rejected as a sqrt/tick mismatch.

## 0.4.0-onetx.93

- A resumed Classic or Composite creation checks native/Orca-marker readiness only when reconciliation has a next step to prepare; a landed activation now reconciles (`complete`, same draft hash) instead of failing with `CLASSIC_NATIVE_NOT_READY`.
- A CLMM/Orca pool whose sqrt price sits exactly on the next tick after a zero-for-one crossing (tick = next - 1) is accepted; it was refused as a sqrt/tick mismatch.
- `MimirClassicNativeNotReadyError.activated` is set when activation already landed and only the first publication is waiting; the message reads `activation done; waiting for a fresh swap to publish`.

## 0.4.0-onetx.92

- Orca Whirlpool sqrt price and tick are validated with Orca's own tick math.
- `damm-onlyb-interval-v1` and `damm-reserve-interval-v3` require permanently locked DAMM v2 liquidity (`0 < locked <= liquidity`); creation is refused otherwise.
- A same-slot refresh that the program accepts without writing (revision unchanged) is no longer rejected as `*_PUBLICATION_NOT_FRESH`; the publication-slot window still bounds freshness.

## 0.4.0-onetx.91

- A reserved source-ring PDA that is an empty System account (any lamport balance) loads as absent instead of malformed.

## 0.4.0-onetx.90

- Classic activation no longer allocates the public source ring; live-refresh loads a feed with or without its rings and checks a ring only when present.

## 0.4.0-onetx.89

- Classic activation leaves the public TWAP and CPMM native proof PDAs as empty System placeholders; creation postconditions and live-refresh cohorts no longer expect them.

## 0.4.0-onetx.88

- Composite activation fees set to 10 % of the original to match the program: 0.8m lamports per current component owner, 0.7m per component plus 1m creation to Treasury.

## 0.4.0-onetx.87

- Composite activation fees halved to match the program: 4m lamports per current component owner, 3.5m per component plus 5m creation to Treasury (simulation enforcement and `estimateFundingCosts` follow).

## 0.4.0-onetx.80

- Mainnet program ID `MIMIR_MAINNET_PROGRAM_ID` is `dGJWYdFVUT8tVsH8CJLrfGwCyy9BzdELa46h3oMiMir` (redeploy at a new address; program, ABI and PDA seeds unchanged).

## 0.4.0-onetx.79

- Composite preparation runs the canonical DLMM point preflight (two-sided active bin, depth, rounded price guard, vault coverage; sealed floor for current-point rows) on every reused existing DLMM row, before any signature or payment.

## 0.4.0-onetx.78

- `prepareMimirStandalonePublication` routes a failed normal exact-wire simulation through the group's `preparationDrift`: a composite tag-87 Custom 46 with a moved canonical CLMM window is typed `PREPARATION_STALE`; an unchanged window keeps the hard error.
- `prepareMimirStandalonePublication` returns the group's `preparationDrift(err, logs)` so a consumer can classify a finalized failed send with its exact error and logs.

## 0.4.0-onetx.77

- Custom 46 on a composite tag-87 below-floor publication simulation and on a creation/first-publication review simulation goes through the same Raydium CLMM window proof as tag 89: a moved canonical tick-array window is typed `PREPARATION_STALE`, an unchanged window keeps the hard error.
- A composite refresh group exposes `preparationDrift(err, logs)` for a failed tag-87 send, applying the same proof to its planning rows.

## 0.4.0-onetx.76

- A composite that reuses an existing direct DLMM compact-point component (adapter 3, SourceConfig `flags = 1`) now runs the DLMM point preflight on it with the authenticated Clock and the source's sealed depth floor, before any collateral funding request, staged activation or payment review. A component whose liquidity left its point window is refused with `DLMM_POINT_UNQUALIFIED` instead of being charged and then failing its first tag-87 publication.
- Resuming a classic creation whose DLMM point/DUAL source is already sealed reruns the point preflight against that SourceConfig's sealed depth floor and keeps it, so pool-only drift after a finalized paid activation no longer changes the draft identity (`RECEIPT_MISMATCH`). An impossible floor still fails closed.
- A tag-89 refresh simulation failing with Custom 46 is classified as typed `PREPARATION_STALE` (retryable) when a Raydium CLMM row's canonical tick-array window moved since planning, including in the same slot; an unchanged window keeps the hard error.

## 0.4.0-onetx.75

- Explicit Meteora DLMM compact-point creation: classic `recipes[i] = "current-point"` and composite `componentRecipes[i] = "current-point"` create a direct DLMM v0/v1 source with SourceConfig `flags = 1` (rows `3.0.m5.k5.E6` / `3.1.m5.k5.E7`: direct vector plus the pinned DLMM program and ProgramData). The DLMM point preflight runs before payment and its fee floor is the source depth floor. Routeable bindings and converter rows are refused. DUAL stays the DLMM default; nothing selects the point recipe implicitly.

## 0.4.0-onetx.74

- A Fresh Meteora DLMM compact-point classic execution (adapter 3, SourceConfig `flags = 1`) no longer fails `decodeMimirClassicExecution` with `InvalidClassicExecution: ring image`. The SourceRing point-only image is admitted for adapters 3, 4 and 6, mirroring the program `unpack_point_only_ring`; the same ring decode serves composite component rows. Other adapters carrying the point flag are still refused, and the AMM v4/PumpSwap sampled-tail paths are unchanged.

## 0.4.0-onetx.73

- DUAL (`dual-native-point`) classic creation on an idle CPMM v0 / DLMM pool no longer fails with `RECONCILIATION_CONFLICT: snapshot is not a finalized source-5 bounded publication`. DUAL rows expect a new `dual-feed-snapshot-v5` codec: the activation snapshot is either the native bounded publication (source 5) or the current-point publication (source 7), validated with the same strictness, and bound to the classic execution proof v2 decision of the same branch (mode, revision, slot). Native-bounded and spot recipes are unchanged; a source-7 snapshot for a non-DUAL recipe is still refused.

## 0.4.0-onetx.72

- Staged composite creation no longer refuses an existing component or SOL-conversion source whose classic SourceRing is the never-sampled Paused sentinel (native-bounded and spot rows never write it; composite steps never read it). The pre-payment `SOURCE_BELOW_FLOOR_UNPUBLISHABLE` refusal now keys only on below-floor sources; a paused SourceConfig is still `PLAN_STALE` and native rows still need native-history readiness.

## 0.4.0-onetx.71

- Meteora DLMM compact current point (adapter 3, v0/v1) is a point-admitted source, mirroring the program `source_flags_admitted`: SourceConfig `flags = 1` on a DLMM mode-5 row now decodes (`decodeMimirClassicExecution`, `decodeMimirCompositeExecution`, `decodeMimirBetaLiveSource`) and compact sources may carry the point bit. Creation defaults, DLMM DUAL rows (`flags = 0`) and the AMM v4/PumpSwap point profile estimate are unchanged.

## 0.4.0-onetx.70

- `DUAL_NATIVE_POINT_V1` (temporal kind 6, CPMM DUAL from N2156/N2174) ported onto the launch line: proof v2 decision readout, CompositeExecutionV2 with the `MIMIRCDP` per-row proof, CSP commitment and typed per-row readout (`mimirCompositeDualPublication`).
- DUAL is the default only for venues without a robust idle mechanism: a new single-pool CPMM v0 or Meteora DLMM classic feed, and a new inline CPMM/DLMM composite component, default to `"dual-native-point"` when the program admits it (localnet or a cluster-enabled capability arm). Existing CPMM components keep the N2174 automatic DUAL; existing DLMM components need an explicit `"dual-native-point"` and a sealed floor inside the point window. Converters stay native; CLMM, PumpSwap, AMM v4, DAMM and Orca are unchanged.
- Meteora DLMM DUAL recipes: visible E7/E8 and routeable E9/E10 (static binding only, never a converter); compact current-point recipes E6/E7 (`[B,Q,P,(M),A,G,PD]`, kind 5). Reason 3 `REBUILDING_AFTER_GAP` is accepted on DLMM rows only (classic proof v2 and `MIMIRCDP` tuple `[1,2,3,2]`).
- DLMM compact point mirrors: `meteoraDlmmPointDepth` (window `ceil(50/s)-1`, exact `classify_dlmm_depths`, two-sided active bin, per-bin 50 bps guard in endpoint form, scale floor 2^24), `meteoraDlmmFeeRatePpm`, `meteoraDlmmPointFloor` (`F = max(ceil(1e6/fee), max(1, depth/2))`) and `classifyMeteoraDlmmDualReadiness` (exact program classifier, cold pristine oracle = insufficient, every program error refused).
- DLMM DUAL creation runs the point preflight before payment and refuses with `MimirBetaDlmmPointError` (`DLMM_POINT_UNQUALIFIED`); the source floor is `F_point`.
- `MIMIRCDP` rows may be all zero (program: a DUAL row stamped below floor, or a row without a price in a NO_PRICE CSP): decoded as `null`, read as `UNAVAILABLE`, admitted only when the bound CSP is Degraded and marks that row (or is NO_PRICE); `mimirCompositeDualPublication` reads Degraded CSPs.
- `mimirCompositeComponentPricingModes`, `MIMIR_TEMPORAL_DUAL_NATIVE_POINT_V1` (`MIMIR_TEMPORAL_CPMM_DUAL_V1` kept as alias), `mimirSnapshotPricingMode`; `expected_descriptor` parity (`flags == 0` outside MTP4) and static SEAL width = E for modes 4/5.

## 0.4.0-onetx.69

- Staged composite creation refuses before any payable step (`SOURCE_BELOW_FLOOR_UNPUBLISHABLE`) when an existing component or SOL-conversion source of a later step is below its configured floor or its ring is not Active, so a later step cannot be left unpublishable after the activation is paid.

## 0.4.0-onetx.68

- Composite Degraded NO_PRICE (program ELF `97df1a34`): when a below-floor component or converter row's retained price outlives its age bound, tag 87 publishes a Degraded CSP with byte 319 = 2 (`PRICE_STATE_NO`). The predecessor's price and clocks are carried (already expired) and the revision advances. `decodeMimirBrowserCompositePublication` accepts byte 319 in {0, 2} and returns `degraded.noPrice`. `mimirCompositePublicationOutcome` returns `priceState: "no-price"` for it: the publication is bound (feed, config, config revision, revision) but not aged. A no-price CSP has no usable price; consumer decode stays Fresh-only.
- A below-floor composite publish refused with `Custom(54)` is now classified. If a component row's retained observation (ring `completed_end_slot`) is older than `maxComponentSnapshotAgeSlots` at the planning slot, the error is `SOURCE_BELOW_FLOOR_UNPUBLISHABLE` with the age bound in the message (a program without Degraded NO_PRICE). Otherwise it is the new code `SOURCE_RING_REFUSED` (a condition other than `DEPTH_BELOW_FLOOR`, or a malformed, identity or generation failure). The classic tag-89 mapping is unchanged.
- `decodeMimirCompositeExecution` component rows expose `ringCompletedEndSlot`.

## 0.4.0-onetx.67

- Classic point creation: the fused activation probe only simulates a packet that itself creates the proposal (single source, or proposal in the activation prefix). When the proposal is staged ahead, the plan takes the staged path instead of simulating against an absent proposal (tag 80 `InvalidAccountData` no longer escapes).
- Classic admission: `assertMimirClassicBoundedMajorityPossible` refuses, before any payable step, `Q = N` cohorts whose non-spot correlation groups can never exceed 5000 bps (`CLASSIC_BOUNDED_WEIGHT_INSUFFICIENT`), e.g. CPMM native + DAMM spot or CLMM spot + DLMM native + DAMM spot. Dispersion/history readiness stays a runtime outcome.
- Composite creation reads the canonical config PDA before simulating a fresh create and refuses `COMPOSITE_ALREADY_EXISTS` (address = existing config, existing ticker in the message).
- Confirmed resume no longer floors pool revalidation at the receipt slot: a paid draft whose 150-slot evidence expired re-proves fresh evidence for the same frozen pools (draft hash unchanged, no second proposal-init); revalidation must still read at or above the receipt floor.

## 0.4.0-onetx.66

- `decodeMimirBrowserCompositePublication` (core) / `decodeCompositePublication` (codec, config-PDA bound): canonical publication decoder accepting the program's exact Fresh CSP or Degraded CSP (status 1, routeability 5, conditions `DEPTH_BELOW_FLOOR` only, known powers, valid rows, capacity 0), returning `degraded`. `decodeMimirBrowserCompositeSnapshotHeader` and consumer admission stay Fresh-only; `mimirCompositePublicationOutcome` uses the new decoder.
- Classic publication gate `mimirClassicPublicationOutcome`: the simulated tag-89 post-state (Fresh or Degraded) must match the signed request (feed id, feed config, config revision, plan hash, revision ≥ signed `nextSnapshotRevision`); its publication clock (Fresh slot 116, Degraded liveness slot 156) lies between the planning read slot and the simulation context, and Fresh is unexpired at the context. Retained-price clocks are not aged; NO_PRICE stays NO_PRICE. Used by `prepareMimirBetaClassicRefresh`; otherwise `CLASSIC_PUBLICATION_NOT_FRESH`.
- Classic refresh group: a below-floor primary row now simulates the tag-89 publish and carries the bound `publication` (Fresh or Degraded) on the group, like composites. `MimirRefreshGroup.publication` covers both outcomes; `check.expectedStatus` stays 0. `prepareMimirStandalonePublication` returns the group's `publication`.
- Composite creation refuses a component whose Core identity asset is absent on this network with `MimirBetaIdentityAssetMissingError` (`IDENTITY_ASSET_MISSING`, reason `identity-asset-missing`, `feed`, `asset`, `explanation`).

## 0.4.0-onetx.65

- Existing-feed capture loader keeps one row per closure address: an RPC-null account becomes the empty system account (`decodeMimirBetaCaptureRpcAccount`), so a naturally absent CLMM tick array no longer fails with `CAPTURE_PLAN_MISMATCH`. A null on a mandatory role is still refused.
- Staged creation resume decodes the current capture closure under the Clock of the same account cohort (read whenever a CLMM, Whirlpool or DLMM source is selected), rebound like live refresh (same pool, descriptor and closure; drift still refused). The frozen draft, receipts and `draftHash` are unchanged; a future observation timestamp is still rejected.
- PumpSwap pools whose pool-native base mint has zero supply are refused with `MimirBetaPoolIneligibleError` (`POOL_INELIGIBLE`, reason `PUMPSWAP_POOL_BASE_SUPPLY_ZERO`); search keeps it as `MimirBetaIneligiblePool.exclusionReason`, and `explainMimirBetaTokenRefusal(code, reason)` explains it.

## 0.4.0-onetx.64

- Composite below-floor publication gate: the simulated CSP post-state (Fresh or Degraded) must be current at the simulation context slot (`minContextSlot` = planning read slot; publication slot ≤ context ≤ `validUntilSlot`, within `max_snapshot_age_slots`; component slots within `max_component_snapshot_age_slots`) and bound to the signed tag-87 request (feed id, config address, config revision, revision ≥ signed `nextSnapshotRevision`), program-owned and non-executable; otherwise `COMPOSITE_PUBLICATION_NOT_FRESH`. A reused Fresh publication at or above the signed minimum is still accepted.
- `mimirCompositePublicationOutcome(post, belowFloorSources, binding)` takes a `MimirCompositePublicationBinding` instead of the previous revision.

## 0.4.0-onetx.63

- Below-floor composite publication (program ELF `0adaf281`): a composite component or composite converter row below its depth floor no longer throws `SOURCE_BELOW_FLOOR_UNPUBLISHABLE` pre-sign. The tag-87 publish is built and simulated; a Fresh or valid Degraded CSP post-state (status 1, routeability 5, `DEPTH_BELOW_FLOOR` only, rows mask, capacity 0, revision advanced) is returned as `MimirRefreshGroup.publication` (`{status:"fresh"}` or `{status:"degraded", conditionFlags, rowsMask, powersMask, priceState, conditionedSources, belowFloorSources}`; row bit i = component i, bit 7 = converter). A program that rejects the stamped ring (`Custom(54)`) still yields `SOURCE_BELOW_FLOOR_UNPUBLISHABLE`; any other post-state is refused with the new code `COMPOSITE_PUBLICATION_NOT_FRESH`.
- Classic converter rows below floor are still refused with `SOURCE_BELOW_FLOOR_UNPUBLISHABLE` (tag 89 unchanged on chain).
- New `mimirCompositePublicationOutcome` (CSP post-state validator).

## 0.4.0-onetx.62

- Below-floor classic publication: a source whose live depth fell under its sealed floor no longer refuses the plan with `PLAN_STALE`; it is reported in `belowFloorSources` and the normal refresh is built. A classic `publish` now accepts a simulated post-state that is Fresh or a valid Degraded snapshot (`validateDegradedSnapshot`, revision advanced) and returns it as `MimirBetaPreparedClassicRefresh.publication` (`{status:"fresh"}` or `{status:"degraded", conditionFlags, priceState, conditionedSources, belowFloorSources}`).
- New `MimirBetaError` code `SOURCE_BELOW_FLOOR_UNPUBLISHABLE`: a below-floor classic converter, composite component or composite converter source is refused before signing (the program rejects a stamped composite/converter ring with `InvalidSourceRing`).

## 0.4.0-onetx.61

- One-character allowance transfer: `buildMimirTransferOneCharAllowanceInstruction` (tag 92, `TransferOneCharAllowanceV1`) moves `amount` credits from the signing holder to a recipient wallet, CAS on the holder revision. The recipient allowance PDA is created at its canonical bump on first transfer, rent paid by the holder. Refuses amount 0, revision 0, values above u64 and self-transfer.

## 0.4.0-onetx.60

- Fused composite review: the tag-81 identity signer index reads the component count and SOL-conversion source from the canonical `COMPOSITE_CONFIG_OFFSETS` (opcode + 119, converter bytes 198..229). 7–12 character tickers no longer read as a converter and refuse a valid signed envelope (`RECEIPT_MISMATCH`) before send or during receipt authentication.

## 0.4.0-onetx.59

- Composite creation: when the planned tag-88/87 producer (`composite:publish` / `composite:init`) does not fit one Transaction v1, new inline `createClassic` DLMM legs bound routeable (3 bin arrays) are recreated native visible (1 bin array, the program's existing direct binding) and refit: SOL-conversion legs first, then components by larger pool, the minimum prefix that fits. Existing feeds keep their sealed binding. Legs with zero visible depth or `DEPTH_BELOW_FLOOR` never switch; floors stay the visible lower bound captured at discovery. Still too large: the pre-payment `MimirBetaPacketRefusalError`.
- `fusedComposite.visibleDlmmLegs` lists the switched legs (`componentIndex`, `converter`, `pool`, `minDepthTo50BpsNative`) for a "reduced depth window" disclosure; `mimirDlmmVisibleFitOrder` exposes the order.

## 0.4.0-onetx.58

- Composite creation probes the first standalone tag-87 publication on every path, warming recipes included, before staging and before any funding facts. If it does not fit one Transaction v1 (keys <= 64, bytes <= 4096), creation throws `MimirBetaPacketRefusalError` (`TRANSACTION_TOO_LARGE`, stage `composite:publish`) with the limiting roles.

## 0.4.0-onetx.57

- Converter activity proof: a DEX transaction counts only when an outer or inner instruction of the pool's DEX program lists the writable pool and that invocation logs `success` (log stack paired with the instruction tree; truncated or unmatched logs refuse). Up to 25 finalized signatures are read; only transactions with such a DEX instruction on the pool spend the 3-candidate budget. `getTransaction` uses `encoding: "json"` with `maxSupportedTransactionVersion: 1`.

## 0.4.0-onetx.56

- Standalone Classic creation: an omitted or `null` recipe on a Raydium CPMM pool resolves to `"native-bounded"`; explicit `"spot"` or `"cpmm-quiet-interval-v2"` wins. Not-ready native history throws `CLASSIC_NATIVE_NOT_READY` before funding facts or any instruction.
- CPMM quiet prime: `prepareMimirBetaClassicQuietPrime` / `client.prepareClassicQuietPrime` (exact sample-only tag 89, refuses a feed without a quiet row before building), `verifyMimirBetaClassicQuietPrime` / `client.verifyClassicQuietPrime` and pure `mimirClassicQuietPrimeOutcome` (`anchored` with `readyAtUnix`/`waitSecs`, `not-anchored`, `conditioned`), `mimirClassicQuietAnchors`.
- Native readiness: `MimirClassicNativeReadiness.reason`, `mimirClassicNativeRebuild` (`ready` / `history-rebuilding` with DLMM `aboutSecs` / `waiting-for-activity`), `inspectMimirBetaClassicNativeReadiness` / `client.inspectNativeReadiness`.

## 0.4.0-onetx.55

- Fresh Classic creation (standalone and inline `createClassic`) with an admitted AMM v4/PumpSwap source and omitted `temporalMode` resolves to `"current-point"`, returned as `prepared.temporalMode`; explicit modes win; a resume with receipts must pass its bound mode.
- Embedded SOL/USDC converter every-leg eligibility (admitted native recipe, ready native history, verified successful DEX transaction writing each pool within the converter's source-activity age) before collateral funding facts and each pre-activation review: `CONVERTER_INELIGIBLE` / `MimirBetaConverterIneligibleError`. `evaluateMimirBetaConverterLegs`, `inspectMimirBetaConverterEligibility` / `client.inspectConverterEligibility`, `rankMimirBetaConverterEligibility`. The planning RPC supplies `getSignaturesForAddress` and `getTransaction`.
- Fused point probe: only compute/size exhaustion or a fee/rent/collateral shortfall splits activation; any other simulated refusal throws before funding or review.

## 0.4.0-onetx.54

- Primary ticker up to 12 characters: 12-byte ticker field; FeedConfig 325/357, CompositeFeedConfig 629/661, tag 80 data 13 B, tag 81 data 662 B, and every execution row/converter/classic offset shifted accordingly. Requires the matching program.
- Ensure-sample tag 87: byte 63 = 1 (sample-only only) makes the signed composite revision and ring heads floors; rows already sampled past their floor are kept, all advanced is a Noop. `encodeMimirFusedRefreshData` / new `decodeMimirFusedRefreshData` (`ensureSample`), floor-aware standalone producer review.
- Refresh-group classic sample and composite warming units sign ensure by default; `exactSample: true` on `createMimirRefreshGroupBuilder` keeps the exact CAS.
- `scripts/migrate-ticker12-layout.ts`: migrates captured old-layout account blobs (CFG/CFC/CLX/CEF) in JSON/hex fixtures.

## 0.4.0-onetx.53

- Tag-88 SEAL static form: a static-binding v1 row carries only its bound prefix plus the AMM-v4/PumpSwap generation pins (`mimirStaticSealWidth`); tag 87 still carries the full dynamic vector. The reconstructed MIX5 initializer drops from 67 keys to 59 keys / 4,009 B. Requires the matching program; the full form stays accepted.
- Composite quality admission: `prepareMimirBetaCompositeFeed` checks every component's program-fixed source confidence and spread, and the SOL converter's confidence, against the immutable composite caps before any payable review, throwing `MimirBetaCompositeQualityError` (`COMPOSITE_QUALITY_INCOMPATIBLE`) with each row, measured value and cap (`mimirBetaSourceQualityFloorBps`, `assertMimirBetaCompositeQuality`). Simulation Custom 79 is classified `INVALID_COMPOSITE_SNAPSHOT`.

## 0.4.0-onetx.52

- Fused publish carries a signed reuse window `maxReuseAgeSlots` (tag 89 bytes 94..96, tag 87 bytes 64..66; lengths unchanged). The program reuses a fresh publication (no write, no fee) only while `clock - snapshot_slot <= maxReuseAgeSlots`, capped at the feed's max snapshot age; otherwise it publishes `current+1` and charges the fee. `0` (or absent on a raw wire) is same slot only.
- Default `MIMIR_DEFAULT_MAX_REUSE_AGE_SLOTS = 2` (~0.8 s): requests in the same burst share one paid publication, anything later republishes and pays. `mimirFusedClassicRequest`, `prepareMimirBetaClassicRefresh` (`maxReuseAgeSlots`) and the refresh-group tag 87 publish apply it; apps may pass any value up to the max snapshot age. `prepareMimirStandalonePublication` authenticates the producer's signed window as is. Sample-only and ensure-sample ignore it.

## 0.4.0-onetx.51

- Tag 89 sample-only `ensureSample` (byte 93 = 1): `previousSnapshotRevision` and ring newest slots are floors; a row already sampled past its floor is kept without write, the others sample from the actual predecessor. `prepareMimirBetaClassicRefresh` signs `sample` in ensure mode unless `exactSample: true`; `mimirFusedClassicRequest` takes `ensure`. `prepareMimirStandalonePublication` authenticates an ensure-sample producer at or below the current state.
- Tag 0 `SnapshotPolicy.minimumRevision`: appends mode byte 1, the snapshot/TWAP revisions are floors and the program returns the accepted `(snapshotRevision, snapshotSlot, twapRevision)`, read with `decodeVerifySnapshotReturnData`. Off-chain verifiers apply the same floors. Policies without it stay exact.

## 0.4.0-onetx.50

- Fused publish (tag 89 classic, tag 87 composite) follows the min-fresh program: `previousSnapshotRevision` is a floor, `nextSnapshotRevision` the minimum landed revision and ring newest slots per-row lower bounds. A fresh publication at or above the minimum, under the same `declaredMaxSnapshotAge`, is reused without write or fee; otherwise `current+1` is published. Sample-only stays exact.
- `prepareMimirBetaClassicRefresh` publish simulation accepts any Fresh landed revision above the read one instead of exactly `previous+1`.
- `prepareMimirStandalonePublication` authenticates a publish producer whose signed revision and ring heads are at or below the current state (above it: `PROGRAM_ABI_MISMATCH`); sample producers stay exact.
- `isRetryableMimirHotStateDrift` / `isRetryableMimirRevisionDrift` take `fusedPublish`: 54 and 58 are then not races.

## 0.4.0-onetx.49

- `readMimirBetaAccountCohort` with venue ProgramData headers (at most 100 addresses, full-account prefix within 64 KiB) uses the bounded atomic prefix read at the maximum observed floor on the first full/header slot disagreement instead of further partition waves. Clock authenticity, truncation, oversized-prefix, >100-address and transport refusals are unchanged.
- `buildMimirExistingFeedFusedRows` reuses a single-source feed's request-local exact-search capture floor for the live load, when that capture is at or above the batched cohort slot, instead of a second Clock/capture revalidation wave. The coherent protocol read and drift checks are unchanged.

## 0.4.0-onetx.48

- Composite creation resolves its distinct existing feeds (and the exact pool searches of each feed's sources) concurrently, one owner per feed, assembled in canonical order; errors surface in canonical order. Every floor, binding and drift check is unchanged.
- `revalidateSelectedPools` first closes the selected pools' frozen read plans in one coherent capture, re-derives each plan from that capture's own primary and requires the same closure; on closure drift or `CAPTURE_PLAN_MISMATCH` it falls back to the primary-then-capture revalidation (PumpSwap always uses the fallback). Search results now carry their capture's Mimir condition word.
- An existing single-source feed resolved during creation reuses the request-local exact-search capture instead of revalidating it again, when that capture is at or above the source read floor.
- `prepareMimirBetaClassicRefresh` probes the execution account alongside revalidation, chooses the native-tailed mode from its descriptors, loads the primary once with execution and snapshot inside the coherent cohort (byte equality against the probe, else `PLAN_STALE`), and loads the converter concurrently.
- `prepareMimirStandalonePublication` with `readAccounts` authenticates from one cohort seeded at `minContextSlot` from the built producers (execution, externals, bound PDAs, admin, Clock per the group's recipes); an incomplete seed falls back to one union read at the newer floor with execution equality. The composite refresh-group builder reads component and converter source configs in the execution/snapshot/admin wave.
- `observeMimirBetaReceipt` / `observeMimirBetaReceiptChain` accept `finalityAttempts` (1..120, default 120). When an expiry proof's exact floor is still not finalized after that bound, they throw `MimirBetaExpiryFinalizingError` (`EXPIRY_FINALIZING`, with `signature` and `floor`); it is neither expired nor retryable.

## 0.4.0-onetx.47

- No runtime or public API change: removed dead private helpers and constants, stale import bindings, and the unused direct dependencies `@orca-so/whirlpools`, `@raydium-io/raydium-sdk-v2` and `decimal.js`.
- README and beta quickstart describe nominal/staged Create Feed, the per-transaction no-split refusal, and devnet mint-oracle discovery.

## 0.4.0-onetx.46

- `prepareMimirStandalonePublication` accepts `readAccounts(addresses, minContextSlot)` and `minContextSlot`: after the execution PDA and meta count are verified, every authentication account (external vectors, snapshot, config, admin, Clock when a tail needs it) is read as one cohort at or above the floor; the cohort's execution must equal the validated execution and every producer of the preparation must share the cohort slot, otherwise `RPC_CONTEXT_MISMATCH` (cohort did not converge). `readAccount` stays supported.
- The refresh-group builder still starts its reads together but settles them in the former order, so refusal precedence under a partial read failure matches 0.4.0-onetx.44.

## 0.4.0-onetx.45

- `prepareMimirStandalonePublication` starts every authentication read of a producer together (external vectors, snapshot, config, admin) once the execution PDA and bounded meta count are verified; all identity/owner/recipe/rebuilt-wire checks are unchanged and run over those fresh results.
- `mimirBetaStandaloneDataSlice(address)` (beta) exposes the SDK's 45-byte header policy for pinned venue ProgramData so standalone readers can request the header only; every other account, including the Mimir capability ELF, stays a full read.
- The refresh-group builder reads execution, snapshot and admin together and resolves component and converter rows concurrently (classic: primary, converter and snapshot). The `compositeInitializer` probe reads config and execution in one context; when execution exists it throws `MimirCompositeExecutionExistsError` (message unchanged, `CompositeExecutionAlreadyExists`) carrying `reuse` for the build of that same preparation.

## 0.4.0-onetx.44

- `decodeFeedCollateralLockHeader` accepts the program's one-character lock state (`FeedCollateralLockStatus.OneCharGranted = 2` with `lockedAmountRaw == 0`) alongside `Locked = 1` with a nonzero amount; mismatched status/amount pairings stay refused. Classic attach and existing-composite initialization now admit a creator-owned one-character lock.
- Built on 0.4.0-onetx.41; the snapshot cap model (`bandCapitalNotional` / max recommended notional) is unchanged from .41. 0.4.0-onetx.42 and 0.4.0-onetx.43 are superseded and must not be used.

## 0.4.0-onetx.41

- Tag 88/90 BEGIN appends the read-only canonical `FeedCollateralLock` PDA (`["feed_collateral_lock", feedId]`) after the instructions sysvar; GROW/SEAL are unchanged. `buildMimirInitFused{Closure,ClassicClosure,CompositeClosure}` take a required `collateralLock`.
- `prepareMimirClassicExecutionAttach` and the refresh-group `compositeInitializer` read the lock and refuse with `INIT_PAYER_NOT_FEED_CREATOR` unless the payer is `lock.creator` (missing/malformed lock: `ACCOUNT_MALFORMED`), before any transaction is built.

## 0.4.0-onetx.40

- `prepareMimirBetaClassicRefresh` in `publish` mode reads the feed snapshot post-state from the same exact simulation and refuses with `CLASSIC_PUBLICATION_NOT_FRESH` before returning a transaction unless it is Fresh (`status` 0), at the next snapshot revision, with a positive publication time; a missing or wrongly owned/sized post-account fails closed. `sample` mode is unchanged.

## 0.4.0-onetx.39

- `observeMimirBetaReceiptChain` observes a pending latest receipt with the single expiry observer; when it is expired, the finalized prefix is reverified at the expiry account context and returned with the sealed expiry, so a finalized predecessor is no longer reported pending.
- `observeMimirBetaReceipt` accepts `minContextSlot`, applied to finalized post-account reads and to the fixed expiry floor.

## 0.4.0-onetx.38

- Export `isMimirBetaCohortNotConverged` from `/beta`: the exact convergence-exhaustion refusal, distinct from other `RPC_CONTEXT_MISMATCH` refusals.
- The atomic cohort fallback requests a uniform `dataSlice` prefix of `max(45, 1 + largest observed full-account length)` bytes instead of complete accounts; refuses unchanged above 65,536 bytes and refuses any non-header account whose returned length reaches the prefix.

## 0.4.0-onetx.37

- `prepareMimirStandalonePublication` accepts a recent-blockhash provider, called once after group building and trusted account authentication, immediately before exact compilation/simulation; a value still works.
- Failed standalone (and strict) simulations throw `MimirBetaSimulationError` (`SIMULATION_FAILED`) carrying the RPC error kind in `errorKind`, e.g. `BlockhashNotFound`.

## 0.4.0-onetx.36

- When sliced ProgramData-header and full-account partitions exhaust convergence, take one atomic read of the complete set (at most 100 addresses) at the highest observed floor, authenticate Clock against its context and trim headers locally; otherwise refuse unchanged.

## 0.4.0-onetx.35

- Expired later paid step reconciles to one retry only with a sealed observer observation proving a baseline-matched post-expiry rollback cohort.

## 0.4.0-onetx.34

- Re-read lagging account partitions at the authenticated leading context without advancing that partition on every retry.
- Expose authenticated confirmed receipts and explicit confirmed next-stage preparation; retain finalized terminal reconciliation.
- Pack current-point proposal/source units and probe combined activation, execution and first-price packets with exact simulation.

## 0.4.0-onetx.33

- Expose the chain-derived Orca quiet readiness deadline.
- Select separate composite init/publication packets when combined execution exceeds transport limits.
- Assemble inline Classics concurrently and coalesce exact discovery within one preparation.
- Bind capability admission to canonical cluster genesis and authenticate standalone producer recipes, account roles and revisions from execution reads. Standalone devnet/mainnet and release-scoped localnet callers must supply `readAccount` from their trusted RPC/closure.

## 0.4.0-onetx.32

- `mimirPlanSession` applies its prefetched floor to multi-account reads (`getMultipleAccountsInfoAndContext`, `getMultipleAccountsInfo`, chunked discovery batches) and refuses responses below it.

## 0.4.0-onetx.31

- Exact existing-feed discovery reads every unique source program, pool and Clock in one coherent batched cohort instead of three serial reads per source; all authenticity checks, capture and selected-pool revalidation are unchanged.

## 0.4.0-onetx.30

- `assertMimirAbi1RecipesCapable` enforces the release recipe scope itself: every row must be cluster-enabled, sampled mode-4 arms
  refuse with `RELEASE_SCOPE_UNSUPPORTED`, and converter rows must be the scalar converter math's native DLMM/CLMM v0 tuples
  (`CLASSIC_CONVERTER_UNSUPPORTED`).
- Manifest verification validates every referenced cell (measured status, hashes, `0 < cuAfter <= limit`, N/S domain, tuple
  membership) even when no recipe is requested.
- Mainnet `runMimirBetaRefreshEvidenceCohort` and `prepareMimirBetaCompositeRevenueClaim` require `assertMimirStrictSimulation`
  before returning a transaction.
- Classic current-point creation that falls back to a staged ready stage refuses an oversized ready packet with the typed
  `classic:ready` refusal before any `COLLATERAL_REQUIRED` return.

## 0.4.0-onetx.29

- Capability manifest schema `mimir-capability-manifest-a2-v3`: admission requires every row's full tuple to be cluster-enabled and
  covered by a referenced measured cell for the packet action, execution kind and row role (primary/converter), with N in 1..5 and
  S in 0..5. An exact shape match is optional; `assertMimirAbi1RecipesCapable` returns its cell ID or `null`. Referenced cell IDs must
  exist with the referencing action.
- `assertMimirStrictSimulation`: mainnet standalone publication, creation reviews, classic refresh and classic attach require an exact
  simulation with `err === null` and `0 < unitsConsumed <= computeUnitLimit`. Classic attach now simulates its exact transaction and
  returns `simulation`.

## 0.4.0-onetx.28

- Creation accepts `fullCollateralPurchase` (requires `allowCollateralFunding`): when collateral is due, it throws
  `COLLATERAL_REQUIRED` regardless of wallet balance with `shortfallRaw = requiredAmountRaw`, for classic and composite creation.
- Chunked and kit coherent cohorts that include the Clock sysvar verify it is authentic and retry the whole cohort until the Clock
  slot equals the RPC context slot.

## 0.4.0-onetx.27

- Claim receipts accept an optional `walletSignedTransaction`: a fee-only wallet rewrite verified by the shared TxV1 verifier is
  recorded as the actual message/hash, while the review, its messageHash and reviewHash stay bound to the original prepared message.
- Claim authentication and reconciliation reconstruct the reviewed message from the wallet bytes, check the tag-63 semantics on it,
  verify the owner signature over the actual bytes and reconcile balances over the actual account vector. V1 receipts stay exact.

## 0.4.0-onetx.26

- New feeds seal every source with liquidity floor 1; cohorts without a current-point source seal depth floor max(1, creation depth / 2), so refresh tolerates capacity declines down to half of creation depth.
- Current-point cohorts keep their previous depth floors; sampled/point budgets unchanged. Existing sealed configs are still enforced exactly.

## 0.4.0-onetx.25

- Explicit or sealed DAMM interval recipes (OnlyB v1, reserve v3) must match the temporal policy selected from the authenticated
  pool bytes; mismatches and unsupported pools refuse with `CLASSIC_RECIPE_UNSUPPORTED` before creation, attach seal, sample and publish.

## 0.4.0-onetx.24

- Staged composite activation: helper and root burn proofs bind the assembled tag-80/81 instruction positions, and fused
  verification and receipt authentication derive those positions from the reviewed instructions.

## 0.4.0-onetx.23

- Standalone publication: mainnet requires a successful exact-wire simulation; the capability genesis must be the canonical
  cluster genesis; only validated tag-87/89 producers are accepted, their wire N/S must match the row metadata and equal
  revisions gate the sample cell.
- Staged composite: the first publication writes the execution account and its receipt admits that write; init and publish
  continuations no longer require activation collateral or one-char allowance.
- `createMimirBetaClient` forwards `abi1ReleaseRecipeScope`; inline `createClassic.temporalMode` is forwarded whenever defined.

## 0.4.0-onetx.22

- `prepareMimirStandalonePublication` accepts `mainnet-beta`, gated by the verified capability, exact recipe cells, packet limits
  and simulation; opt-in `releaseRecipeScope` / `abi1ReleaseRecipeScope` refuses rows outside the pinned release recipe scope on
  every cluster, localnet included, with `RELEASE_SCOPE_UNSUPPORTED` (new `assertMimirAbi1ReleaseRecipeScope`).
- `PrepareCompositeFeedArgs.stagedExecution`: `composite:activate`, then `composite:init` (tag-88 closure only), then
  `composite:publish` (first tag 87); the default automatic fused path is unchanged.
- Inline composite `createClassic` takes `temporalMode`, forwarded to the Classic creation.

## 0.4.0-onetx.21

- `createUpsertAdminConfigV1Instruction` takes `cluster` (default `"mainnet"`). Economic bounds apply on mainnet/devnet
  to admin updates and to upgrade-authority creation (no current header, revision 1); localnet is unbounded.
  Upgrade-authority rotation still compares against the current header.
- An admin-mode update that changes `adminAuthority` (legacy bootstrap binding) skips the economics no-op and bounds.
- DAMM v2 pool activation: canonical type byte, slot and timestamp modes; unknown modes are refused.
- Shadow freshness is bounded by the authenticated Clock age for classic, composite and conversion sources; PumpSwap
  stable fees use canonical USDC.

## 0.4.0-onetx.20

- `createUpsertAdminConfigV1Instruction` takes `authorityRole: "admin" | "upgradeAuthority"` (default `"admin"`). In
  `"upgradeAuthority"` mode the header's `adminAuthority` need not equal the signer and the canonical ProgramData account
  (new `findMimirProgramDataAddress`) is appended readonly as account 4.
- Admin mode checks bounds client-side: refresh fee 0..=1,000,000 lamports, owner share 0..=10,000 bps, creation base
  > 0, multiple of 10, <= 1e15 raw. Optional `currentAdminConfigHeader` refuses a no-op (`AdminConfigNoOp`); in
  upgrade-authority mode it also requires a pure rotation (only `adminAuthority` and `configRevision + 1` change,
  else `InvalidAdminRotation`). Other instruction bytes are unchanged.

## 0.4.0-onetx.19

- `assertMimirAbi1RecipesCapable` matches a cell's first N recipe tuple keys (component rows) and its last S keys
  (converter rows) as two separate sorted multisets instead of by position, because canonical component order depends
  on the feed instance. Action, kind, N/S, converter flag, measured status, `cuAfter`, hashes and per-recipe
  cluster-enabled + candidate membership remain exact. Instruction bytes are unchanged.

## 0.4.0-onetx.18

- The exported generic closure builder `buildMimirInitFusedClosure` applies the converter admission itself when
  `tag === 88`, before BEGIN is built, so every public tag-88 path refuses unadmitted converter rows with
  `CLASSIC_CONVERTER_UNSUPPORTED`. `buildMimirInitFusedCompositeClosure` inherits the check. Tag 90 and S=0 are unchanged.

## 0.4.0-onetx.17

- The exported composite builders `buildMimirInitFusedCompositeClosure` (tag 88) and
  `buildMimirFusedCompositeRefreshInstruction` (tag 87) apply the converter admission themselves, so the recurring
  refresh path and direct callers refuse unadmitted converter rows with `CLASSIC_CONVERTER_UNSUPPORTED` before any
  composite instruction is built. Component admission and S=0 composites are unchanged.
- Inline classic-assembly converters: composite creation still prepares the converter's own component activation
  instructions before the composite admission check; it refuses before any composite closure or packet is built and
  submits nothing.

## 0.4.0-onetx.16

- The existing-CFC composite cutover initializer (`compositeInitializer`) applies the same converter admission and
  refuses unadmitted converter rows with `CLASSIC_CONVERTER_UNSUPPORTED` before the tag-88 closure is built.

## 0.4.0-onetx.15

- Composite creation refuses SOL conversion converter rows the scalar converter math cannot consume (e.g. CPMM native)
  with the typed `CLASSIC_CONVERTER_UNSUPPORTED`, before any instruction is built. DLMM v0 native (E7/E9) and CLMM v0
  native (E8) converters still build. Existing admitted shapes build byte-identical transactions.

## 0.4.0-onetx.14

Mainnet candidate; rolls up onetx.12 and onetx.13. Existing shapes build byte-identical transactions.

- Explicit mode-3 recipes, per-pool DLMM `direct`/`routeable` binding, composite recipe hydration,
  recurring Orca marker refresh with E9, and coherent routeable DLMM `active ± 1` bin arrays (onetx.12).
- Composite creation with a sample-only mode-4 row expects no root snapshot create and no refresh fee.
- Classic converter rows admit CLMM v0 native (`1/0/2`, E8) (onetx.13).
- A staged `classic:ready` expects the bounded snapshot codec for native and interval rows, like the fused path.
- Exported refresh-group rows (`classicUnit`, `composite`) are rebuilt from the sealed descriptors: native tails,
  routeable DLMM edges, temporal tails and Orca mode-3 generation pins.
- The composite refresh reads the Clock as a Sysvar account (owner and 40-byte length checked) instead of a Mimir account.

## 0.4.0-onetx.13

- Classic converter rows admit CLMM v0 native (`1/0/2`, E8) next to DLMM v0 native E7/E9, matching the program's `converter_admitted`.
  Every other converter class still refuses with `CLASSIC_CONVERTER_UNSUPPORTED`. Existing shapes build byte-identical transactions.
- Composite creation with a sample-only mode-4 row expects no root snapshot create and no refresh fee.

## 0.4.0-onetx.12

Explicit mode-3 recipes, per-pool DLMM binding variant, composite recipe hydration. Existing shapes build byte-identical transactions.

- Classic recipes accept the mode-3 arms `cpmm-quiet-interval-v2` (`2/0/3/1/7`), `orca-marker-quiet` (`0/0/3/0/9`),
  `damm-onlyb-interval-v1` (`7/0/3/2/5`) and `damm-reserve-interval-v3` (`7/0/3/3/5`) for fresh creation, attach and composite rows.
  An incompatible family/version is refused with `CLASSIC_RECIPE_UNSUPPORTED`; no spot fallback. Clock and the venue
  Program/ProgramData generation are authenticated in the same cohort; an unready Orca marker publish refuses with `CLASSIC_NATIVE_NOT_READY`.
- Recurring tag-89 refresh of a sealed Orca marker row emits E9 (Program/ProgramData at 7/8).
- `withMimirBetaPoolBindingVariant` selects `direct` (default) or `routeable` per DLMM pool; revalidation, evidence hashing and the
  creation comparison keep it, so classic, converter and composite creation inherit it.
  A routeable DLMM vector loads the `active ± 1` bin arrays coherently even when they fall outside the capture plan's depth window.
- Composite creation takes `componentRecipes` and `converterRecipes`: explicit native (existing native-tail loader, readiness against
  the authentic Clock) and mode-3 rows for existing and inline Classic components; inline Classic assembly keeps the requested recipe.

## 0.4.0-onetx.11

- Fresh classic native creation refuses before readiness unless its cohort Clock is a non-executable 40-byte Sysvar account
  whose slot equals the cohort slot and whose timestamp is nonnegative (shared with refresh).

## 0.4.0-onetx.10

- Recurring classic tag-89 externals of sampled AMM-v4/PumpSwap rows use the deployment cluster's program/ProgramData pins
  (devnet no longer gets the mainnet pins).

## 0.4.0-onetx.9

Native fresh classic creation, converter digest errata, composite reconcile, AMM-v4 cluster owner.

- Fresh classic creation accepts native-bounded recipes on CLMM, CPMM and DLMM, with a readiness preflight against the authentic
  Clock (`CLASSIC_NATIVE_NOT_READY`); no spot fallback. Native converter rows are supported.
- Errata E1: the classic definition digest binds the converter FeedConfig bytes `[48,80)`, as the program does.
- Staged composite execution reconcile hydrates the execution receipt after readiness.
- The Raydium AMM-v4 administrative owner comes from the cluster table (`ammV4AdministrativeOwner`; devnet `DRayqG9R…`).

## 0.4.0-onetx.8

Capability manifest a2-v2, classic attach, N1446 review fixes.

- Manifest a2-v2: cells select by action (`init`, `publish`, `sample`), execution kind, exact N/S and the ordered recipe tuple; exactly one
  measured candidate cell must match. Classic refresh defaults to the client's verified capability. `assertMimirCapabilitySdkPackage`
  binds the manifest to the bundled SDK version and tarball SHA-256.
- Classic attach: `ClassicExecutionV1` attaches to an existing classic feed with an explicit CPMM recipe; the system-owned empty
  execution envelope is admitted.
- Standalone publication verifies each fused unit in `updates + publish` with its own action, kind, recipes and N/S; a mixed
  tag-89 + tag-87 group needs both a classic and a composite cell. `MimirRefreshUnit.abi1` carries a unit's recipes.
- Composite refresh evaluates readiness first: a warming tag-87 packet is verified as `sample`, a publish as `publish`.

## 0.4.0-onetx.7

N1423 review fixes.

- Mint oracle discovery, verification and the USD quote defaults resolve venue programs, Orca config, CPMM geometry and labeled
  stable quote mints from the per-cluster profile (`usdStableQuoteMints` on `MimirBetaClusterTable`); devnet defaults to cUSDC v2.
- R10: `mimirClassicSampleOnlyRows(layout, minSources)` returns the selected row indices (temporal-module primary rows, every
  primary row under quorum, every converter row); ring heads still cover all rows.
- `MimirSourceConditionedError` points to the tag-89 private execution flow; deleted-tag guidance removed from declarations.
- Breaking: `mimirClassicSampleOnlyRows` takes `minSources` and returns row indices.

## 0.4.0-onetx.6

N1410 review fixes (lanes A and B) and A2 rulings R10, R11, R12.

- Strict classic proof binding: `EvidenceV1` rebuilt from the mirror, rings and embedded converter snapshot; context-aware
  `decodeMimirClassicExecutionAccount` (owner, PDA/bump, active, source set revision, definition digest), now also used by
  `prepareMimirBetaClassicRefresh`.
- Legacy tag 60/77/82/83 verifiers, provenance, frontier grammar and encoders removed.
- Consumer budget contracts bound to the verified deployment capability, with cell domains checked.
- Classic `S>0`: SOL conversion source in creation and live refresh; ABI-1 capability gate on classic tag 90/89.
- Classic refresh accepts a warming or zeroed snapshot (mode-4 sample-only before the first publish).
- AMM-v4 market programs are per cluster; devnet admits the OpenBook devnet programs.
- Mint oracle resolves `devnet` through the devnet cluster profile.
- R10: sample-only rows are every primary row then every converter row.
- R11: a pure-spot primary (`min_sources == N`, spot recipes only) binds snapshot source 1, flags 0, support zero; other sets reject source 1.
- R12: `MIMIR_CLASSIC_ADMITTED_CONVERTER_RECIPES` (DLMM-native v0); other converter recipes throw `CLASSIC_CONVERTER_UNSUPPORTED` before building.
- Breaking: `verifyMimirConsumerBudgetContractV1(contract, sha, capability)`; `preflightMimirConsumerAdmissionV1({ capability })`.

## 0.4.0-onetx.5

Generic consumer admission (Mimir is consumer-agnostic) and A2 rulings R1, R2, R4, R5, R6, R7, R8.

- Consumer admission: `preflightMimirConsumerAdmissionV1` over a hash-pinned `mimir-consumer-budget-a2-v1` contract whose
  opaque `cases` and cells the consuming program supplies; `consumerAdmission` on prepared creations; `mimirCompositeWitnessA2`;
  manifest `consumerBudgets[]`. Consumer-named types, case lists and constants are removed; a test ratchets `src/` clean.
- R1: quorum classic feeds (`min_sources < N`) schedule sample-only tag 89 until every primary ring is READY.
- R2/R4/R5: all-zero proof = absent, else valid bit; native-bounded roles reject quiet/sampled bits; `support_start = 0` valid, end > start.
- R7: `mimirClassicMinSources` (default `Q = N`); `Q < N` needs DLMM-native primaries, else `CLASSIC_QUORUM_UNSUPPORTED`; applied in classic creation.
- R8 (replaces R3): converter EvidenceV1 is slot-coherent: flags 0, bytes [16,64) zero, floor > 0, `1 <= effective_Kc <= Kc <= S`,
  primary's declared age, `0 <= publication_slot - converter_snapshot_slot <= 2`, `valid_until >= publication_slot`.
- R6: one-tx classic creation `[identity, 78, 80, 90 BEGIN, 90 SEAL, 89]` unchanged.
- An oversized `classic:ready` throws `MimirBetaPacketRefusalError` with its limiting roles.

## 0.4.0-onetx.4

A2 line (only SDK line going forward) with the N1379 fixes merged and N1380 findings 1, 3, 4, 5, 7, 8 (partial), 11 closed.

- Plans: Merkle-v1/ring-v1 with binding version 0 or 1, synchronous recomputed plan hash and frozen scalars; binding flows from
  the plan into fresh, existing-source and cutover rows.
- Strict sealed rows (composite and classic): FeedConfig reserved bytes and revision, active SourceConfig with nonzero revisions
  bound to its plan, plan bound to its feed, frozen descriptor/variant, A1.1 zero-as-absent rings/modules.
- Frozen `point_ok`: classic primary rows admit point mode 5; mode 4/5 rows carry the trailing Instructions sysvar (A2 §5).
- Staged ABI-1 composite launch when the fused packet does not fit: `composite:activate` (identity + tag 81), then
  `composite:execution` (tag-88 closure + first tag 87). A stage that still does not fit throws `MimirBetaPacketRefusalError`
  with its limiting roles. Trading actions stay one transaction.
- Colada A2 admission: initializer and fresh-creation setup views are mandatory; composite cells carry the five-role witness
  (converter SourceConfig0 when converted); classic tag-90/89 creations attach the admission.
- Capability: per-action bank cells (`exactElfCells`), full recipe tuple with binding variant, source count and converter shape;
  CU evidence is a receipt over the exact compiled message or a matching cell. D3 gates tags 87/88/89/90.
- Composite mode-4 sampling surfaces `MimirCompositeSamplingRequiredError` (the builder's `warmingRecovery`).
- A1.2: devnet admits AMM-v4/PumpSwap with cluster pins; the in-memory slot rewrite and orphaned gelig vectors are gone.

## 0.4.0-onetx.1.1

Fixes against frozen program `1fdb497` / ELF `f3d8e5f4…`.

- Recipes: `mimirAdmittedRecipe` / `mimirExpectedDescriptor` port the frozen table; mode 4/5 set the Instructions-sysvar bit,
  mode-5 converter rows and AMM-v4 v1 are refused, plan binding and slot gap come from SourcingPlan/SourceConfig, ring v1 only.
- A1 sample-only: fresh mode-4 creation appends a `0/0` fee-zero tag 87 after Seal; the composite refresh group emits
  `r/r` fee-zero sample-only tag 87 (absent CSP → `0/0`) until every mode-4 row is ready, then publishes.
- `decodeMimirCompositeExecution` decodes every embedded image strictly (A1.1 zero-as-absent rings/modules) and rederives
  each descriptor and membership variant.
- CU evidence is a simulation receipt over the exact instructions or a fully matching cell (`instructionsSha256`);
  D3 applies the localnet capability rule with exact recipes.
- Composite creation with `colada` runs `preflightColadaCreationV1` and attaches `fusedComposite.colada`.
- D0 translates ComputeBudget opcodes 1–4 into the TxV1 config (CU limit, heap, loaded data; price on the translated limit).
- AMM-v4/PumpSwap generation pins are cluster-indexed (mainnet PumpSwap 454,596,406; devnet admits both).
- Simulation failures parse bigint `InstructionError` fields; the residual tag-65 reconciliation branch is removed.

## 0.4.0-onetx.1

ABI-1 (Oct 12 one-transaction release). Breaking: composite publication is tag 87 only.

- Removed: tag 65 (`RefreshCompositeSnapshotV1`) encoders/builders/constants, tag 71/72 metadata-cache builders and
  decoders, cache error names (custom 82/83 stay reserved holes), the `split-publish-in-consumer` planner mode,
  converter-snapshot reuse, staged Composite `configure`/`existing-ready`/`classic-activate` steps, and
  `prepareConfiguredCompositeActivation`. Removed tags 65–72 are rejected everywhere; no compatibility route remains.
- Added `CompositeExecutionV1` (`composite_execution` PDA): exact §4.1 layout, strict decoder, recipe derivation (§6.4),
  tag 88 `InitFusedCompositeV1` BEGIN/GROW/SEAL closure and tag 87 `RefreshFusedCompositeV1` CAS builder; errors 89–94.
- Fresh Composite creation is one transaction (definitions/CFC + complete tag 88 + ready tag 87) or a
  `TRANSACTION_TOO_LARGE` refusal; temporal recipes return `fusedComposite.warmupPublication`. Existing CFCs use
  `compositeInitializer` (same tag 88 API). The refresh-group builder emits one tag 87 unit.
- D0: ComputeBudget directives become TxV1 message config at compile; classic proposal/appends/activation/first
  publication pack greedily and split only where the next unit no longer fits.
- D3: `prepareMimirStandalonePublication` flattens `updates + publish`, compiles and simulates once; mainnet disabled.
- `verifyMimirAbi1Capability` / `observeMimirAbi1Deployment` gate every tag 87/88 producer off localnet;
  `preflightColadaCreationV1` admits creation against the hash-pinned `colada-mimir-budget-v1` contract.

## 0.3.18

- Raydium CPMM native kind 2 uses the sound in-place envelope: every non-latest entry with raw span `T` in
  [134, 1800] s is a candidate; `L = floor(scale(D/T))`, `U = ceil(scale((D+T-14)/(T-14)))`, `M = L + (U-L)/2`;
  selection minimizes `max(h, |S-M|)/M` exactly (ties: lower `h/M`, then newer start); proof start = `t_s + 14`.
  Fingerprint domain `MIMIR_RAYDIUM_CPMM_NATIVE_RING_V3` over raw `t_s, e, C_s, C_e, L, U`. The mixed opening
  enforces raw span [134, 1800] s and `M` as the exact midpoint.
- Every Transaction v1 compiled by `compileMimirBetaTransactionV1` carries `priorityFeeLamports` of at least
  `MIMIR_BETA_TRANSACTION_V1_MIN_PRIORITY_FEE_LAMPORTS` (14,000 = 10,000 µlamports/CU at 1,400,000 CU); a larger
  caller fee is kept. Review/reconciliation envelopes accept this priced config (and the legacy unpriced one).
- Mixed-bounded plans open every Raydium CPMM kind 2 proof in execution mode (`0x82` + live CPMM tail); the
  serialized kind 2 opening is rejected on chain.
- Tag 65 component pairs are `[component FeedSnapshot, SourceConfig]` (conversion tail unchanged; tag 72 keeps
  rings). The refresh-group builder publishes each component through its own tag 77→83 unit before tag 65, and
  skips the separate converter publication when the conversion feed is itself a component.

## 0.3.17

- 0.3.17: re-release of 0.3.15 content (trusted program id for non-production deployments) under a new version.

## 0.3.15

- `verifyMimirFeedConfigV1` takes an optional trusted Mimir program ID from the consumer's deployment config
  (default: the canonical program). Owner checks, config/snapshot PDA derivation and the feed policy commitment all
  use that value, bound to the authenticated config fact. Accounts owned by any other program fail closed. With no
  override, results are identical to 0.3.14.

## 0.3.14

- A single Raydium CPMM classic feed selects `mixed-bounded-v1`. The mixed planner publishes through native tag 77 +
  tag 83 kind 2 while the pool's observation history qualifies, and through quiet kind 5 otherwise. When neither
  qualifies, it returns typed warming. It never emits tag 60.
- The mixed CPMM quiet-context hash uses the cluster's CPMM deployment slot, so devnet quiet modules verify.
- Recorded rdv replay tests cover JUPRA busy (kind 2), quiet (kind 5) and warming.

## 0.3.13

- End-to-end strong OnlyB warm-up tests through `planMimirRefresh` on the recorded devnet DAMM v2 state with its
  authenticated Clock: no anchor gives typed warming with tag 77 only; an anchor 119 s old gives
  `remainingWarmupSeconds = 1` without tag 82; at 120 s tag 85+77+82 is simulated and verifies to an authenticated plan.
  None of the warming cases simulates.

## 0.3.12

- A single Raydium CPMM classic feed always selects `cpmm-quiet-interval-v2`, including before its temporal module
  exists (the first tag 77 creates it). The tag-60 pairing could not publish: tag 77 with the CPMM observation writes a
  native-bounded ring that tag 60 refuses (`INVALID_SOURCE_RING`), and the spot form has no authenticated activity.
- Devnet replay tests from recorded devnet-profile JSON-RPC: CPMM quiet plan (devnet pair only, header-only ProgramData)
  and cold DAMM v2 strong OnlyB typed warming (tag 77 only, no simulation).

## 0.3.11

- Plan session: with `prefetchedAccounts`, every live fallback read carries `minContextSlot = max(caller, supplied floor)`;
  contextual and learned-batch responses below the floor are rejected and never cached.
- Devnet CPMM temporal planning resolves the CPMM program/ProgramData pair (`DRaycpLY…` / `3KvTa2…`) from the deployment
  cluster's executable-generation pin. Both tag-77 builders take an optional `cluster` and accept only that cluster's
  pair; `3KvTa2…` is read header-only.
- DAMM v2 strong OnlyB: the planning Clock is authenticated (owner, executable, 40-byte layout, slot, time) before the
  warmup decision; an inauthentic Clock fails with `RPC_CONTEXT_MISMATCH` before simulation.
- Instructions for already-valid mainnet plans are unchanged.

## 0.3.10

- Includes 0.3.9. Planner readiness is typed where it previously surfaced a custom 54 or `PLAN_STALE`.
- DAMM v2 strong OnlyB: a cold or warming interval throws `MimirDammOnlyBIntervalUnavailableError`
  (`code: "MimirDammOnlyBIntervalUnavailable"`, `reason: "warming"`, `feedId`, `remainingWarmupSeconds`,
  `refreshOnlyInstructions`) before tag 82 is simulated. With no anchor, `refreshOnlyInstructions` holds tag 77.
- Meteora DLMM: a missing canonical oracle throws `MimirNativeObservationUnavailableError`
  (`code: "MimirNativeObservationUnavailable"`, `adapter: "meteora-dlmm"`, `reason: "missing-oracle"`, `feedId`,
  `sourceIndex`), which maps to not-ready `native-missing-oracle`, dependency `dex-activity`.
- Instructions for already-valid plans are unchanged.

## 0.3.9

- Includes the 0.3.8 planning work: plan-session prefetch, one blockhash per plan, memoized PDAs, concurrent composite
  components, and the optional `MimirPlanningReuse` API (`recentBlockhash`, `prefetchedAccounts`).
- Devnet cluster. `MimirCluster`/`MimirBetaCluster` accept `"devnet"`, with the table the devnet program build checks:
  CPMM `DRaycpLY…` and CLMM `DRayAUgE…`; Orca, DLMM and DAMM v2 on their mainnet program ids; Orca WhirlpoolsConfig
  `FcrweFY1…`; quotes SOL and cUSDC v2/v1 (classic: cUSDC v2/v1); collateral COLA `ADb8…`; retained-bucket TWAP minimum
  coverage 9,000 bps. Raydium AMM v4 and PumpSwap fail closed on devnet in discovery, creation and refresh
  (`MimirSourceFamilyUnavailableOnCluster`).
- Venue executable-generation pins and deployment times are per cluster (`mimirExecutableGenerationPins`,
  `mimirVenueDeploymentUnix`): devnet CPMM ProgramData `3KvTa2…` at slot 498,629,438, Orca slot 439,560,432 / unix
  1,770,107,735, DLMM slot 466,305,525 / unix 1,780,277,719, DAMM v2 slot 503,166,267. Devnet proofs verify against
  these and fail closed against mainnet pins, and the reverse.
- Devnet creation contexts refuse an admin config with `collateral_required = 0`, as the program does.
- Mainnet and localnet are unchanged: same descriptors, plans and instruction hashes as 0.3.8.

## 0.3.8

- Planning makes fewer RPC round trips with the same instructions. `createMimirRefreshGroupBuilder` and
  `buildMimirExistingFeedLiveRefreshEnvelope` run each build on a plan session: Mimir-owned and executable accounts a
  target read on its previous plan are fetched in one coherent `getMultipleAccounts` and served to single-account reads
  (sysvars and other accounts stay live); one blockhash serves every simulation of the plan.
- `planMimirRefresh` fetches one blockhash per plan, shared by its simulations, and hands the caller's reuse to the builder.
- Composite builds prepare components and the SOL converter concurrently.
- PDA derivations are memoized by program and seeds (`getProgramDerivedAddress` in beta, `findProgramAddressSync` in the
  live refresh paths).
- New optional `MimirPlanningReuse` (`recentBlockhash`, `prefetchedAccounts`) on `planMimirRefresh`,
  `assessMimirRefresh`, the refresh group builder and `buildMimirExistingFeedLiveRefreshEnvelope`. Prefetched entries
  carry `{ data, slot, owner }`; only entries at the newest slot given are used, and a read with a higher
  `minContextSlot` goes to the RPC.

## 0.3.7

- Feed variant recovery is memoized per `(baseMint, quoteMint, feedId)`, including misses. New
  `recoverMimirBetaFeedVariantAsync` runs one search at a time, yields to the event loop about every 8 ms or 2,048
  candidates and shares in-flight searches per key; `listMimirBetaPairFeeds` and composite preparation use it.

## 0.3.6

- `readMimirBetaAccountCohort` reads ordinary accounts and pinned ProgramData headers (45-byte `dataSlice`) concurrently
  at one floor and accepts only when every partition reports the same context slot (4 attempts, then
  `RPC_CONTEXT_MISMATCH`); the returned slot is that exact slot.

## 0.3.5

- Chunked cohort reads (more than 100 addresses) fetch every chunk concurrently at one `minContextSlot` floor and accept
  only when all chunks report the same context slot, retrying with the floor raised to the highest slot seen (4 attempts),
  then `RPC_CONTEXT_MISMATCH`. The returned slot is that single exact slot; mixed-slot results are no longer labelled
  with the maximum slot.
- Generic chunk helpers fail closed with `RPC_CONTEXT_MISMATCH` when a chunk response length differs from its request.
- Routeable depth acquisition keeps its single native read (requests are already capped at 64).

## 0.3.4

- Multi-account reads are chunked at 100 addresses. Coherent cohort reads floor later chunks at the first chunk's
  context slot and return the highest slot; pair-feed listing no longer fails on pairs with more than 14 feeds.
- Unbounded web3 reads (mint-oracle vault/pool/bin-array batches, capture-plan loads) use the same chunking.

## 0.3.3

- Classic creation checks variant 0 occupancy on a fresh journey (variant omitted or `0`) and throws `VARIANT_TAKEN`
  before simulation instead of failing with program error Custom 3.

## 0.3.2

- `selectMimirClassicProofRequirement` returns `mixed-bounded-v1` for a single Orca Whirlpool (0), Raydium AMM v4 (4) or
  PumpSwap (6) source at revision > 0 with snapshot source 1, the state right after creation. `planMimirRefresh` no longer
  throws `MimirUnknownPublicationFamily` for these feeds.

## 0.3.1

### One-character ticker allowance

- `deriveMimirOneCharAllowancePda`, `decodeMimirOneCharAllowance` and `getMimirOneCharAllowance(rpc, wallet, { programId })`
  read the 26-byte `[b"one-char", wallet]` allowance; an absent account reads as count 0 at revision 0.
- `buildMimirSetOneCharAllowanceInstruction` encodes governance tag 86 (wallet, expected revision, new count).
- `scripts/grant-one-char.ts --wallet <addr> --count <n> --keypair <path> --program <id> --rpc <url>` simulates by default
  and sends only with `--send` (`npm run grant:one-char`).
- Beta Classic and Composite creation accept 1-character tickers: the allowance PDA takes the creator collateral slot,
  no COLA burn or COLA token account is required, and a zero allowance fails with `ONE_CHAR_ALLOWANCE_REQUIRED`.
- `computeMimirBetaTickerTariff` returns 0 for 1-character tickers.
- Review and simulation checks count activations from created identities, not BurnChecked proofs, so the burn count
  can be lower than the activation count. Lengths 2–7 are unchanged.
- One-character receipts authenticate the executed effect; historical revision values are not authenticated.
  Verification checks the finalized successful wallet-signed transaction, canonical PDA and bump, executed consumption K
  at tags 80/81, and a current revision of at least 1 + K. `oneCharTransition.revisionAfter` is advisory metadata.
- `getMimirOneCharAllowance` rejects an executable program-owned allowance account.

## 0.3.0 (breaking)

### Renamed public symbols (no aliases)

The legacy v1 cap names are removed. Old keys fail closed where silently ignoring them could pass a check:
`MINT_ORACLE_MARKET_FLAGS.MANIPULATION_COST_LOW` throws on access, and a long-tail policy carrying
`minManipulationCostFloorNative` throws.

| Removed | Replacement |
|---|---|
| module `./manipulationCost.js` | `./feeLossVector.js` |
| `evaluateManipulationCostVector` | `evaluateFeeLossVector` |
| `computeManipulationCostVectorHash` | `computeFeeLossVectorHash` |
| `normalizeManipulationCostVectorValue` | `normalizeFeeLossVectorValue` |
| `stringifyManipulationCostVectorReport` | `stringifyFeeLossVectorReport` |
| `MANIPULATION_COST_VECTOR_HASH_DOMAIN` | `FEE_LOSS_VECTOR_HASH_DOMAIN` (value unchanged) |
| `EvaluateManipulationCostVectorArgs` | `EvaluateFeeLossVectorArgs` |
| `ManipulationCostVectorSource` | `FeeLossVectorSource` |
| `ManipulationCostVectorFailure`, `ManipulationCostVectorFailureCode` | `FeeLossVectorFailure`, `FeeLossVectorFailureCode` |
| `ManipulationCostGroupSummary` | `FeeLossGroupSummary` |
| `ManipulationCostVectorEvaluation` | `FeeLossVectorEvaluation` |
| error `InvalidManipulationCostVector` | `InvalidFeeLossVector` |
| `MINT_ORACLE_MARKET_FLAGS.MANIPULATION_COST_LOW`, flag name `MANIPULATION_COST_LOW` | `FEE_LOSS_FLOOR_LOW` (bit unchanged) |
| policy key `minManipulationCostFloorNative` | `minFeeLossFloorNative` |
| decoded `manipulationCostFloorNative`, `manipulationCostFloorNativeMin` | `feeLossFloorNative`, `feeLossFloorNativeMin` |
| decoded snapshot `manipulationCostFloor` | `attackerSetFeeLossFloorMirror` |
| decoded composite `manipulationCostFloor` | `componentMinFeeLossFloor` |
| decoded snapshot `maxRecommendedNotional` | `bandCapitalNotional` |
| decoded composite `maxRecommendedNotional` | `componentMinCapitalFloor` |
| `verifiedMaxRecommendedNotional`, `capV2VerifiedMaxRecommendedNotional` | `verifiedBandCapitalNotional`, `capV2VerifiedBandCapitalNotional` |
| `manipulationCostFloorWindow`, `minDepthTo50BpsWindow` | `sanityFeeLossFloorWindow`, `sanityMinDepthTo50BpsWindow` |

Wire bytes, account offsets and the hash domain value are unchanged.

### Added

- Refresh planner (`beta/refreshPlanner`): `planMimirRefresh`, `assessMimirRefresh`, `verifyMimirPublicationForConsumer`,
  `mimirPublicationHeadroomSlots`, `assertMimirPublicationSupportsK`, `mimirReadinessFromBuildError`,
  `mimirSampledRefreshReadiness`, `mimirComputeUnitLimitInstruction`, `MIMIR_REFRESH_MAX_COMPUTE_UNITS`.
  Plans are `inline`, `split` or `split-publish-in-consumer`; split plans confirm prep txs in order before the consumer and
  replan on a miss. Readiness is `ready` (from the stored publication, with K slots of headroom), `needs-full-refresh`,
  `needs-spaced-refreshes` or `not-ready`.
- Node refresh-group builder (root): `createMimirRefreshGroupBuilder` (options `commitment`, `converterReuseMinSlots`),
  `mimirRefreshWarmingRecovery`, `mimirConverterReusable`, `selectMimirClassicProofRequirement`.
- Rent sysvar helpers (`beta/rent`): `MIMIR_RENT_SYSVAR`, `decodeMimirRentSysvar`, `computeMimirRentExemptLamports`,
  `readMimirRentSysvar`, `getMimirRentExemptLamports`. Rent-exempt amounts are read from the Rent sysvar.
- Error codes `PUBLICATION_AGE_UNSUPPORTED` and `RENT_THRESHOLD_UNSUPPORTED`.
- `compileMimirBetaTransactionV1({ priorityFeeLamports })` and `MimirBetaTransactionV1Config.priorityFeeLamports`.
- `prepareMimirBetaLiveRefresh(..., commitment)` and `MIMIR_COMPOSITE_SNAPSHOT_COMPUTE_UNITS`.

### Changed

- `evaluateMintOracleProgramRiskTier` matches the program floors over operator-domain venues: TierB needs 3 sources /
  2 venues / 2 correlation groups, TierA 4 / 3 / 3 (previously, e.g., 3 sources over 2 venues rated TierA).
- Composite CPMM components publish a spot-only tag 77 (no native observation account).
