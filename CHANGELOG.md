# Changelog

## 0.7.6 - 2026-10-28

### Changed

- API mode reads prices with `POST /v1/feeds` (the final API routes); `/v1/prices` is no longer used. Public types and results are unchanged.

### Fixed

- A landed transaction is no longer reported `EXPIRED`: a lagging node, a rate-limited or a failed read during the wait counts as unknown, and `expired` needs a status read at or past the expiry slot. The wait ends confirmed, failed, expired or, after 120 s, `PENDING` with the signatures. A finalized wait polls at once instead of waiting for the WebSocket.
- A throw from `onStep` on `sent` no longer ends the wait: it is rethrown once the step is confirmed, failed, expired or timed out, so an in-flight purchase never reaches `after`.
- AGENTS.md says to call again with `after: error.signatures`.
- An error raised before any step on a resume call (a planning read, discovery) keeps the `after` it was given in `signatures`.
- The `PENDING`, `EXPIRED` and `WALLET_REJECTED` hints say to call again with `after: error.signatures`; calling again without it buys the COLA again.

### Added

- Resume without buying COLA twice: `createFeed` / `createIndex` take `after` (or `resume.after`); a COLA purchase that landed there is reused. One whose status or transaction cannot be read (a lagging node, a read error) is `PENDING` (`later`) with the signatures kept on the error, never bought again. The purchase is read as standard JSON (`getTransaction` `json`, any transaction version, as legacy, v0 or v1), so it is recognised on any RPC. Absence counts as "never landed" only for an unconfirmed send whose blockhash expired, absent at a confirmed slot fence on a node whose ledger covers its send slot; a verified purchase that a node does not show, or one older than the node's history, is `PENDING` (`later`): resume through an RPC with transaction history.
- Errors carry every sent signature, JSON-safe (`{ kind, signature, slot }`, slot a string, `"0"` while unconfirmed, with `lastValidBlockHeight` and, for an in-process purchase, `sentSlot`), usable as `after` or `resume.after`. A purchase absent on chain whose `lastValidBlockHeight` is not passed yet may still land: `PENDING`, never bought again.
- Server split: a `buy-cola` that ends `PENDING` (including a wait that throws) or `EXPIRED` returns its signature on the error; passed back in `after` or `resume.after` (both are read), it is checked on chain before any new purchase. Every split step error carries the verified signatures so far (a sent `buy-cola` included), so resuming with them after a failed `create+price` re-plans it and reuses the COLA. A malformed `after` is a `MimirError`.

## 0.7.5 - 2026-10-28

### Fixed

- Server split (`skipSend`): only a purchase is re-planned. Retrying a landed `create+price` or `first-price` (after `PENDING` or a lost response) answers `ready` again, and a non-fused `create` step is sent, then `first-price`.
- `FEED_EXISTS` for the payer's own feed says "this is your feed".
- Existing feeds are read over variants 0–16, every variant creation can pick.
- `planFeed` with `rpc`: the unreachable-API hint says `discovery: 'rpc'`.

### Docs

- Calling `createFeed` again starts over and buys the ticker COLA again; the server split resumes from `after`.

## 0.7.4 - 2026-10-28

### Fixed

- Server split (`skipSend`): after a landed `buy-cola` (its finalized transaction signed by the payer and calling Jupiter), the next step is `create+price`; a second signed `buy-cola` is never sent, and an already-landed signed step is not re-sent. A step counts as a purchase from its wire's programs, not its label.
- Server split: `ready` also requires the feed to be the payer's feed for the requested mint (`createFeed`) or the ticker's claimed feed (`createIndex`).
- A composite CREATE without a fused first price gets its `first-price` step again.
- The base mint is checked before pool resolution, also with `pools`: an invalid string is `INVALID_INPUT`, a non-mint or a pool of another mint is `NOT_FOUND`.
- The relay refuses a step whose program index is out of range; a batch item's `retry` outside the four values becomes `never`.
- The unreachable-API hint says to pass `{ rpc }` for on-chain reads and pool discovery.

### Docs

- `exponent` describes `native.mantissa` on a converted price; API-mode conversion wording.
- Migrating from 0.6 (for 0.8.0): `import { getPrice } from '@quantulabs/mimir-sdk/advanced'`; the root exports `Mimir` and `MimirError`.

## 0.7.3 - 2026-10-27

### Fixed

- Sending works on Agave 4.3.2 and the mainnet RPCs: `getSignatureStatuses` always carries `searchTransactionHistory`.
- Server split (`skipSend`): `ready` comes from the feed on chain (Mimir-owned, created by the payer, priced), never from the receipts' labels; a signed `buy-cola` is re-planned before it is sent; only steps that call the creation programs are relayed.
- A payer that already holds WSOL can buy the ticker COLA.
- An existing index is `FEED_EXISTS` with its feed; a DLMM current point that cannot publish is `UNPRICEABLE` with a hint. Mimir program errors classify before the price code loads.
- `watch` keeps its 2 s floor for a NaN or huge interval; one failed batch item keeps the API's code and retry; an address answer is checked against the request.
- The SOL to USDC conversion runs only while Mimir's SOL feed is fresh or needs a refresh, and takes the worse status and older age of the two.
- A walletless dry run plans with a fresh random payer; resuming your own unpriced feed skips pool discovery.

### Changed

- A converted price no longer has SOL-unit exact fields at top level: `priceX64`, `lowerX64`, `upperX64` and `mantissa` are null there and live in `price.native`.
- The tariff and fees are read only from AdminConfig at each creation; the docs no longer list figures. `MIMIR_V1_DEFAULT_TICKER_TIER_TENTHS` is removed.
- `./advanced` exports `recommend` without its internal helpers.

## 0.7.2 - 2026-10-27

### Added

- `new Mimir(opts?)`: one client with `price`, `prices`, `watch`, `createFeed`, `createIndex`, `withFreshPrice` and `sign`. The root exports `Mimir` and `MimirError`; every 0.7 name moves to `./advanced` unchanged.
- Reads default to the free keyless Mimir API (`https://api.mimirfeeds.io`, option `api`); `rpc` switches everything to your RPC, with zero API calls. `watch` polls one batch request per tick (default 5 s, minimum 2 s).
- Prices in USDC: a SOL-quoted feed is converted through Mimir's own SOL/USDC feed and carries `native`; `Price.source`.
- `createFeed({ mint })`: the ticker comes from the token's verified symbol (first free of `SYMBOL` … `SYMBOL19`), pools from the API or a bounded scan of the venue programs on your RPC, checked on chain and picked by the app's recommender. `dryRun`, `skipSend` + `sign` (stateless server split), `require`, `variant: "new"`.
- Wallet inputs: secret-key bytes or base58, web3.js `Keypair`, `CryptoKeyPair`, `@solana/kit` signers, Wallet Standard, wallet-adapter, `{ address, sign }`; Transaction v1 only.
- Codes `NO_WALLET`, `WALLET_UNSUPPORTED`, `WALLET_REJECTED`, `TOKEN_AMBIGUOUS`, `FEED_EXISTS`, `NO_POOL`, `PENDING`, `INSUFFICIENT_COLA`, `RATE_LIMITED`, `CAPACITY`, `UPSTREAM_UNAVAILABLE`, one hint each.
- `./advanced`: `recommend`, `poolCandidates`, `resolveToken`, `searchTokens`, `autoTicker`, `existingFeeds`, `normaliseWallet`.

### Changed

- A SOL-quoted classic or composite draft carries the SOL/USDC conversion source; a USDC-quoted one does not.
- `createFeed` without `pools` takes the candidates from the Mimir API or the on-chain scan; a refused eligibility chunk splits down to single pools.
- `onStep` is awaited and its events carry `index` and `of`.

## 0.7.1 - 2026-10-27

### Changed

- Beta errors are `instanceof`-safe across entries.
- `./create` loads no beta code until a creation runs.
- Post-swap draft reuse and one-simulation purchase.
- Composite CREATE carries the media memo.

## 0.7.0 - 2026-10-27

### Added

- `@quantulabs/mimir-sdk/create`: `planFeed` (a plan: steps, estimated SOL, prompts, recipe trade-offs, warnings; signs nothing) and `createFeed(plan, { sign })` (each step built just in time with its exact review, sent and awaited at `finalized`). Default classic: 2 approvals, the COLA purchase then CREATE with the first price in one transaction.
- `planComposite` / `prepareCompositeStep` / `createComposite`: a composite (index) over 2 to 5 existing classic feeds (ticker or feed id, decimal quantity), on the same plan → review → sign → confirm contract as `createFeed`. The plan carries `activationFeeLamports`.
- Plans carry the ticker tariff (`tariffColaRaw`, `tariffCola`); `totalLamports` excludes it.
- `prepareFeed` and `prepareComposite` stay as deprecated aliases of `planFeed` and `prepareCompositeStep`.
- `Price.liveError`: set when a live read fell back to the stored price; `watchPrices` reports it through `onError` once per failure burst.
- Error hints per code (`TICKER_NOT_FOUND`, `INVALID_INPUT`, `TICKER_TAKEN`).
- `jupiterSwapBuild({ apiKey? })`: Jupiter's keyless `GET /swap/v2/build`, public and rate-limited; `buildSwap` is injectable. Every build is validated and simulated.
- `keyPairSigner(keyPair)` for Node bots.
- The first price can ride in the CREATE transaction; the review records it as `review.firstPrice`.
- `./beta` exports the creation modules.
- `MimirErrorCode`: `TICKER_TAKEN`, `UNPRICEABLE`, `INSUFFICIENT_SOL`, `SWAP_UNAVAILABLE`, `REVIEW_CHANGED`, `NOT_SUPPORTED`.

- `FeedReceipt.state: "pending"`: a step was sent and its outcome is unknown; resume with `planFeed`.

### Changed

- `createFeed` waits with the caller's RPC only (`rpc` in the plan args or in its options), polls at most once per second, and retries 429 and transport errors with backoff (Retry-After honoured).
- `FeedPlan.args` no longer carries the RPC URL.
- RPC failures in `/create` (HTTP 429 retried first) map to `RPC` with `retry: "later"`; an unfunded payer is `INSUFFICIENT_SOL`.
- Public type declarations no longer need `@types/node`.
- The COLA purchase asks Jupiter for `transactionVersion=1` and keeps the first-price network fee in reserve.

### Not yet

- Interval recipes.

## 0.6.1 - 2026-10-27

### Added

- `listFeeds({ rpc })`: every feed as `{ feed, ticker, kind }`. Needs an RPC that allows `getProgramAccounts`.
- `watchPrices(feeds, onPrice, { rpc, intervalMs = 5000 })`: polls `getPrices`; returns the unsubscribe function.
- `Price.generation`: the feed account generation to pin.
- `withFreshPrice({ simulate: true })` sets the compute-unit limit to the simulated units plus the planned refresh units, so a refresh that lands later and needs a full publish still fits. `withFreshPrice` also takes web3.js `TransactionInstruction`s and returns the same type.
- Root API: `getFeedInfo` (a feed's pools, venues, depth to move each pool 50 bps in USDC, components, sealed dispersion cap; SOL-quoted depth converted with Mimir's own SOL price), `decodeFeedInfo`, `scoreFeed` (feed score 0-100 and band, information only), `recommendPools` (Auto pool pick with per-candidate score deltas) and `venueLabel`.
- Feed score v2: `scoreFeed` returns `marketFit` (`{ fit, eligible, confFloorBps, reason }`, option `marketMaxConfBps`, default 100) and scales the score by 0.6 when the feed does not fit a market (e.g. a lending/perps market) as created; `null` when any depth is unknown, not a finite non-negative number, or older than 150 slots (pass the `FeedInfo` as is). `FeedPool` adds `feePpm`, `confBps`, `mode`, `depthSlot`; `FeedInfo` adds `slot`. `dlmmRouteableDepth` gives a routeable DLMM candidate the depth creation seals.

### Fixed

- A load-balanced RPC whose reads do not converge on one slot: the refresh planning is retried once, then throws `MimirError` `RPC` with `retry: "now"`.
- Error messages show the RPC host only, never the URL (keys).
- `getFeedInfo`: a ring older than 150 slots is replaced by a simulated refresh (the stored ring stands if it fails); SOL-quoted depth uses the live SOL price. `scoreFeed` uses fees only when every pool of an exchange has one.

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
