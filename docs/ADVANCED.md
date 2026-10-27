# Advanced entry points

The root entry (`@quantulabs/mimir-sdk`) exports the `Mimir` client and `MimirError`, and bundles for a browser. Three subpaths expose the lower layers. They are advanced and **may change in any release**, including a minor one.

## `@quantulabs/mimir-sdk/advanced`

Every 0.7 root and `./create` name, unchanged: `getPrice`, `getPrices`, `watchPrices`, `withFreshPrice`, `refreshInstructions`, `mergeFreshPrice`, `toWeb3Instruction`, `simulatePrice`, `listFeeds`, `decodePrice`, `getFeedInfo`, `scoreFeed`, `recommendPools`, `dlmmRouteableDepth`, `venueLabel`, `MIMIR_PROGRAM_IDS`, `planFeed`, `createFeed(plan, opts)`, `planComposite`, `createComposite`, `prepareFeedStep`, `prepareCompositeStep`, `keyPairSigner`, `jupiterSwapBuild`; and the client's parts: `recommend`, `poolCandidates`, `resolveToken`, `searchTokens`, `autoTicker`, `existingFeeds`, `normaliseWallet`. `./create` still re-exports the create names for 0.7 code.

Also, moved from the root in 0.6.0: the V0 account codecs, instruction builders, PDAs, source graph, routeable depth, mint oracle and consumer helpers that earlier versions exported from `@quantulabs/mimir-sdk`. It expects a global `Buffer` (Node, or a polyfill in a browser). Replace `from "@quantulabs/mimir-sdk"` with `from "@quantulabs/mimir-sdk/advanced"` for these names.

## `@quantulabs/mimir-sdk/v1`

The V1 account layouts and instruction builders the root API is built on.

- `V1Layout`: byte offsets of the feed and composite accounts.
- Decoders: `decodeV1ClassicFeed`, `decodeV1CompositeFeed` and related, plus `checkV1ConsumerPin` to check a pinned program id, address and generation.
- Discovery: `listV1ClassicFeeds`, `listV1Composites` (these use `getProgramAccounts`, which many RPC providers restrict).
- Refresh: `prepareMimirV1ClassicRefresh`, `prepareMimirV1CompositeRefresh` (also at `./v1/refresh`), single-feed, reading through a `@solana/web3.js` `Connection`.

## `@quantulabs/mimir-sdk/beta`

Feed creation and ownership, as used by the [Mimir app](https://app.mimirfeeds.io). Browser-safe.

- `createMimirBetaClient`: an injected client. Every deployment value (program ids, collection) is passed explicitly; there are no cluster defaults. Its methods (`listPoolSources`, `searchSpotPools`, `prepareSimpleFeed`, `prepareCompositeFeed`, `inspectFeedOwnership`, …) return the next unsigned transaction with a review of what it writes. The SDK never sends a transaction or picks an RPC endpoint.
- `compileMimirBetaTransactionV1`: compiles instructions to a Transaction v1 message.
- Instruction builders, account codecs, rent and error helpers used by the client.

Creating a feed costs a ticker fee and account rent: see [Fees](https://mimirfeeds.io/docs/guides/fees.html).

## Deprecated exports

In `./advanced`: `createMimirRefreshReadConsumerInstructions`, `createMimirAuditedDirectReadConsumerInstructions` and `createMimirCompositeRefreshReadConsumerInstructions` remain exported for compatibility and are deprecated. Use `withFreshPrice`.
