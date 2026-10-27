# Changelog

## 0.7.0 - 2026-10-27

### Added

- `@quantulabs/mimir-sdk/create`: `prepareFeed` (a plan: steps, estimated SOL, prompts, recipe trade-offs, warnings; signs nothing) and `createFeed(plan, { sign })` (each step built just in time with its exact review, sent and awaited at `finalized`). Default classic: 2 approvals, the COLA purchase then CREATE with the first price in one transaction.
- `jupiterSwapBuild({ apiKey? })`: Jupiter's keyless `GET /swap/v2/build`, public and rate-limited; `buildSwap` is injectable. Every build is validated and simulated.
- `keyPairSigner(keyPair)` for Node bots.
- `prepareReview({ firstPrice })`: one tag 89 / 87 compiled after the CREATE core; recorded as `review.firstPrice` and authenticated. Reviews without it hash and authenticate as before.
- `./beta` exports the creation modules (`prepareV1SimpleFeed`, `prepareCollateralPurchase`, `observeV1Operation`, recipes, …).
- `MimirErrorCode`: `TICKER_TAKEN`, `UNPRICEABLE`, `INSUFFICIENT_SOL`, `SWAP_UNAVAILABLE`, `REVIEW_CHANGED`, `NOT_SUPPORTED`.

### Not yet

- Interval recipes and `prepareIndex` in the facade.

## 0.6.1 - 2026-10-27

### Added

- `listFeeds({ rpc })`: every feed as `{ feed, ticker, kind }`. Needs an RPC that allows `getProgramAccounts`.
- `watchPrices(feeds, onPrice, { rpc, intervalMs = 5000 })`: polls `getPrices`; returns the unsubscribe function.
- `Price.generation`: the feed account generation to pin.
- `withFreshPrice({ simulate: true })` sets the compute-unit limit from a simulation, +10%. `withFreshPrice` also takes web3.js `TransactionInstruction`s and returns the same type.
- Root API: `getFeedInfo` (a feed's pools, venues, depth to move each pool 50 bps in USDC, components, sealed dispersion cap; SOL-quoted depth converted with Mimir's own SOL price), `decodeFeedInfo`, `scoreFeed` (feed score 0-100 and band, information only), `recommendPools` (Auto pool pick with per-candidate score deltas) and `venueLabel`.

### Fixed

- A load-balanced RPC whose reads do not converge on one slot: the refresh planning is retried once, then throws `MimirError` `RPC` with `retry: "now"`.
- Error messages show the RPC host only, never the URL (keys).

## 0.6.0 - 2026-10-27

First public release.

### Added

- Root API: `getPrice`, `getPrices`, `decodePrice`, `refreshInstructions`, `withFreshPrice`, `simulatePrice`, `toWeb3Instruction`, `MimirError` (with `retry` and `hint`), `MIMIR_PROGRAM_IDS` and the `Price` type. `getPrice` and `getPrices` need no configuration: they read mainnet through Solana's public RPC unless `{ rpc }` is given. They are live by default: a feed whose stored price is not fresh gets its refresh simulated, never sent (`live: true`); `{ live: false }` reads storage only. `Price.status` is `fresh`, `needs-refresh`, `degraded` or `none`; `Price.mode` is `standard` or `current-point`. Read-only RPC calls retry HTTP 429/503 twice (`Retry-After`): retried twice, within 20 s in total.

### Changed

- The root entry is the easy API only, and bundles for a browser with no Node built-in (`node:crypto`, global `Buffer`). The previous root surface (V0 codecs, instruction builders, PDAs, source graph, routeable depth, mint oracle, consumer helpers) moved from the root to `@quantulabs/mimir-sdk/advanced`; see [ADVANCED.md](docs/ADVANCED.md).

### Fixed

- The default mainnet program id is now `hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR`. Earlier versions defaulted to `hMuPDstPQEb5uaYc6d5N18Rz4srL1Bewc5fYibMimiR`, a closed deployment; the root API refuses accounts it owns.

### Removed

- The `./internal/instructions` subpath.

### Deprecated

- `createMimirRefreshReadConsumerInstructions`, `createMimirAuditedDirectReadConsumerInstructions` and `createMimirCompositeRefreshReadConsumerInstructions`, now in `./advanced`. Use `withFreshPrice`.
