# Advanced entry points

The root entry, `@quantulabs/mimir-sdk`, exports the `Mimir` client, `MimirError`, and the session stores `memorySessionStore` and `browserSessionStore`. It covers reading, refreshing and creating. The sub-paths below expose the layers it is built on; they can change between releases, so pin the SDK version when you use them.

## `new Mimir()` options

| Option | Meaning |
|---|---|
| `wallet` | Signs transactions; omit it to read only. The kinds it accepts: [CREATE.md](./CREATE.md#which-wallet-can-i-pass). |
| `rpc` | Your RPC URL. Every read and transaction goes there, nothing to the Mimir API. Without it, reads use the Mimir API and transactions Solana's public RPC. Creation needs it. |
| `wsUrl` | The WebSocket for confirmations. Default: `rpc` with `ws(s)://`. |
| `cluster` | `"mainnet"` (default) or `"devnet"`. Devnet needs `rpc`; Mimir has no published devnet deployment yet. |
| `api` | The Mimir API base URL, for self-hosting or tests. |
| `buildSwap` | The builder of the COLA purchase. Default: Jupiter's keyless build. |
| `sessionStore` | Where session wallets are kept ([`via: "session"`](./CREATE.md#wallets-that-sign-only-legacy-transactions)). Default: IndexedDB with Web Locks, in a browser. |

## Which entry point?

| Import from | What it is for | Use it instead of the root when… |
|---|---|---|
| `@quantulabs/mimir-sdk` | The `Mimir` client: read, watch, refresh, create | (the default) |
| `/advanced` | Function-style API with exact onchain fields, step-level creation, V0 helpers | you need `status`, `priceX64`, `generation`, your own `Connection`, or code written for the earlier root API |
| `/v1` | V1 account layouts, decoders and instruction builders | you decode feed accounts or build Mimir instructions yourself |
| `/v1/refresh` | Single-feed refresh preparation through a web3.js `Connection` | you build a refresh with your own connection and no Mimir client |
| `/create` | The create functions, under their earlier import path | existing code imports them from there; new code uses the root or `/advanced` |
| `/beta` | The injected client the Mimir App uses for creation and ownership | you build a creation UI and control every deployment value |

```mermaid
flowchart TD
  root["@quantulabs/mimir-sdk<br/>Mimir, MimirError"] --> adv["/advanced"]
  adv --> v1["/v1 · /v1/refresh"]
  adv --> beta["/beta"]
  create["/create"] -. same names as .-> adv
```

## `/advanced`

```ts
import { getPrice } from "@quantulabs/mimir-sdk/advanced";
```

<details>
<summary>Everything it exports</summary>

| Group | Names |
|---|---|
| Read | `getPrice`, `getPrices`, `watchPrices`, `decodePrice`, `simulatePrice`, `listFeeds`, `getFeedInfo` |
| Refresh | `withFreshPrice`, `refreshInstructions`, `mergeFreshPrice`, `toWeb3Instruction` |
| Pools and scores | `scoreFeed`, `recommendPools`, `recommend`, `poolCandidates`, `dlmmRouteableDepth`, `venueLabel` |
| Create | `planFeed`, `createFeed(plan, opts)`, `planComposite`, `createComposite`, `prepareFeedStep`, `prepareCompositeStep`, `jupiterSwapBuild` |
| Tokens and tickers | `resolveToken`, `autoTicker`, `existingFeeds` |
| Wallets | `keyPairSigner`, `normaliseWallet` |
| Constants | `MIMIR_PROGRAM_IDS` |
| V0 helpers | Account codecs, instruction builders, PDAs, source graph, routeable depth, mint oracle and consumer helpers |

</details>

The V0 helpers expect a global `Buffer`: Node, or a polyfill in a browser.

Code written for the earlier root API keeps working with one change: import from `/advanced`.

```diff
- import { getPrice } from "@quantulabs/mimir-sdk";
+ import { getPrice } from "@quantulabs/mimir-sdk/advanced";
```

## `/v1`

The V1 account layouts and instruction builders.

| Export | What it does |
|---|---|
| `V1Layout` | Byte offsets of the feed and index accounts |
| `decodeV1ClassicFeed`, `decodeV1CompositeFeed`, … | Decode a token feed or an index account |
| `checkV1ConsumerPin` | Check a pinned program id, address and generation |
| `listV1ClassicFeeds`, `listV1Composites` | List feeds with `getProgramAccounts`, which many RPC providers restrict |
| `prepareMimirV1ClassicRefresh`, `prepareMimirV1CompositeRefresh` | Prepare one feed's refresh through a web3.js `Connection` (also in `/v1/refresh`) |
| `buildMimirV1SetRefreshFeeInstruction`, `buildMimirV1SetPauseInstruction` | Set the refresh fee and owner share, or pause and resume Mimir. Signed by the admin authority stored in `AdminConfig`. |
| `buildMimirV1ReclaimExcessRentInstruction` | Return an account's rent above its minimum (below) |

While Mimir is paused, refreshes and creations wait; reads, claims and transfers continue.

Where `buildMimirV1ReclaimExcessRentInstruction` sends the rent:

| Account | Form | Goes to |
|---|---|---|
| Token feed | `creator`: the original creator | The creator. Refresh fees not yet paid stay in the feed, also after a transfer. |
| Token feed | The live owner as payee, with `classic: { treasury, registry, expectedOwnerShareBps }` | The owner's share of the refresh fees, signed by the owner at the expected share; a changed share invalidates it. When the owner is also the creator, the rent excess too. |
| Index | — | The live owner, after its unpaid fees |
| Ticker claim | — | The creator |

Keep a token-feed reclaim out of any transaction that writes the Registry, such as a fee or pause change: `assertMimirV1ReclaimNotBatched` checks it.

## `/beta`

Feed creation and ownership, as the [Mimir App](https://app.mimirfeeds.io) uses them, in a browser or in Node.

| Export | What it does |
|---|---|
| `createMimirBetaClient` | An injected client. You pass every deployment value: program ids and collection. |
| its methods (`listPoolSources`, `searchSpotPools`, `prepareSimpleFeed`, `prepareCompositeFeed`, `inspectFeedOwnership`, …) | The `prepare…` methods return the next unsigned transaction, with a review of what it writes; `listPoolSources`, `searchSpotPools` and `inspectFeedOwnership` read |
| `prepareV1CompositeFeedJourney` | Create an index and any missing component feeds, each in its own step. The whole set is checked before the first paid step. |
| `compileMimirBetaTransactionV1` | Compile instructions to a Transaction v1 message |
| Instruction builders, account codecs, rent and error helpers | The parts the client uses |

Your code picks the RPC and sends the transactions. Creation costs: [CREATE.md](./CREATE.md#costs).

## Deprecated exports

| In | Deprecated | Use instead |
|---|---|---|
| `/advanced` | `createMimirRefreshReadConsumerInstructions` | `withFreshPrice` |
| `/advanced` | `createMimirAuditedDirectReadConsumerInstructions` | `withFreshPrice` |
| `/advanced` | `createMimirCompositeRefreshReadConsumerInstructions` | `withFreshPrice` |
| `/create`, `/advanced` | `prepareFeed` | `planFeed` |
