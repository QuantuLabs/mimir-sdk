# Advanced entry points

The root entry (`@quantulabs/mimir-sdk`) covers reading prices and refreshing them in your transaction. Two subpaths expose the lower layers. They are advanced and **may change in any release**, including a minor one.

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

## Deprecated root exports

`createMimirRefreshReadConsumerInstructions`, `createMimirAuditedDirectReadConsumerInstructions` and `createMimirCompositeRefreshReadConsumerInstructions` remain exported for compatibility and are deprecated. Use `withFreshPrice`.
