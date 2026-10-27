# Changelog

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
