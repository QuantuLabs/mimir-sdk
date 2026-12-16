# Create feeds and indexes

The basics are in the [README](../README.md#create-a-feed). This page has the details. Creation needs `rpc`, dry runs included.

## What happens

```text
 createFeed({ mint })
   │
   ├─ read the token's symbol; stop if it already has a feed    (FEED_EXISTS)
   ├─ find its pools on your RPC, check each onchain, pick the set
   ├─ take the first free ticker: WIF, WIF1 … WIF19
   │
   ├─ approval 1   buy-cola       buys the ticker's COLA with SOL
   └─ approval 2   create+price   creates the feed and records its first price
                                  └─ waits for "finalized" → { state: "ready", … }
```

- Each step is built and simulated just before you approve it. The wallet may raise the network fee and add its own safety checks, such as Solflare's Lighthouse assertions: any other change gives `REVIEW_CHANGED`, and nothing is sent.
- The COLA purchase is built by Jupiter (`GET /swap/v2/build`, public and rate-limited), then checked and simulated before you sign. `new Mimir({ buildSwap })` replaces the builder.

## Pools

Without `pools`, the SDK checks up to 8 pools, 4 per exchange, and picks the best-scoring set whose creation fits one transaction: USDC pools, unless the SOL pools score at least 5 higher. The others appear in `poolStatus` as `not-shown`; list one in `pools` to check it.

With `pools`, each pool must hold the mint (`NOT_FOUND` otherwise). A pool that cannot price is left out and named with its reason in `warnings` and `poolStatus`; `NO_POOL` when none can.

Each pool is priced by a recipe:

| Recipe | Price |
|---|---|
| `"native-bounded"` | The pool's own price history. Default on Raydium CLMM and CPMM (a CPMM pool's oracle must be written within the last 1,800 s). |
| `"default"` | The pool's current price. On PumpSwap and Raydium AMM v4, a one-pool feed uses the current point. Default everywhere else, Meteora DLMM included. |
| `"current-point"` | The price at the pool's current point. |

A default native recipe whose first price would not be fresh falls back to `"default"`, with a « reduced security » warning; a source that is only busy is tried again instead, before anything is sent. A recipe you pass in `recipe` is used as given.

A feed is **market grade**, the grade lending and perps markets look for, when it has two or more pools or one pool priced by its history or current point. `require: "market-grade"` refuses anything less with `NO_POOL`.

A feed that mixes current-price pools with history or current-point pools publishes only while the latter hold more than half the weight. The default weights ensure it; your own `weights` that cannot are refused with `CLASSIC_BOUNDED_WEIGHT_INSUFFICIENT`.

A Token-2022 token is priced from Raydium CLMM, Meteora DLMM and PumpSwap pools, and from PumpSwap only when it is the pool's base token.

## Costs

The fees are set onchain and read at each creation: a dry run shows the live amounts. Your wallet may raise the network fee when it signs.

- **Ticker:** COLA, burned. The amount depends on the ticker's length: 2 characters cost the most, then 3, then 4, then 5 to 12.
- **Rent:** the feed account's rent stays in the feed. Its creator can reclaim rent above the minimum with `buildMimirV1ReclaimExcessRentInstruction` (`/v1`).
- **First price:** the refresh fee, at most `maxRefreshFeeLamports`.
- **Index:** an activation fee, `activationFeeLamports`.

| Dry-run field | Meaning |
|---|---|
| `ticker` | The ticker the creation would claim |
| `steps` | Each step's `kind` (`"buy-cola"`, `"create+price"`, `"create"`, `"child-price"`, `"first-price"`) and its estimated cost |
| `tariffCola` | The ticker fee, in COLA |
| `maxRefreshFeeLamports` | The most the first price can pay in refresh fee |
| `totalLamports` | The SOL the steps need: rent, network fees, the refresh fee and, for an index, the activation fee. The SOL spent on COLA shows in the `buy-cola` step's review. |
| `warnings` | Read these before you create |
| `pools` | Each pool and the recipes it supports |
| `mix` | The set's exchanges and correlation domains, each pool's weight (`weightsBps`), and the lowest weight share of its history and current-point pools (`qualifiedBps`) |
| `poolStatus` | Every pool listed or found: `eligible`, `refused` (with the reason), `unavailable` (paused, opening later, no liquidity now, or a failed read) or `not-shown` |

## `createFeed` options

| Option | Meaning |
|---|---|
| `mint` | The token mint to price (required) |
| `ticker` | Your own ticker instead of the automatic one |
| `quote` | `"USDC"` or `"SOL"`: use pools with that quote. Prices are returned in USDC either way. |
| `pools` | Your own pool addresses. A set whose creation does not fit one transaction gives `CREATION_TOO_LARGE`, naming the pool to remove first. |
| `recipe` | One recipe for all pools, or one per pool in the order of `pools` |
| `weights` | One integer from 1 to 10,000 per pool, in the order of `pools`. Default: equal, or the weights that make a mixed set publish (named in `warnings`). |
| `require` | `"market-grade"` or `{ minScore }`: refuse a weaker set (`NO_POOL`) |
| `variant` | `"new"`: create another feed for a token that already has one |
| `via` | `"session"`: create through a session wallet ([below](#wallets-that-sign-only-legacy-transactions)) |
| `onStep` | Awaited progress events. `prepared` means « approve step `index` of `of` in your wallet »; on the session route the session wallet signs its own steps. |
| `after` | Resume an interrupted creation ([below](#resume-after-an-interruption)) |
| `dryRun` | Return the plan and its cost; send nothing. Needs no wallet. |
| `skipSend`, `payer`, `resume`, `signed` | [Server + browser](#server--browser-build-on-the-server-sign-in-the-browser) |

The result is `{ state: "ready", ticker, feed, price, signatures, cost }`: `price` as in [Read a price](../README.md#read-a-price), `signatures` each step's `{ kind, signature, slot }`, and `cost` the sum of the debits the SDK reviewed, `{ sol, lamports }`; a wallet that raises the network fee pays that much more. `warnings` names the pools not used, a reduced security and a first price not checked before payment.

Display name, image and categories are managed in the [Mimir App](https://app.mimirfeeds.io).

## Index components

`createIndex` takes 1 to 5 existing feeds. Name each by ticker, feed address or mint:

| You give | The SDK uses |
|---|---|
| A ticker or a feed address | That feed |
| A mint | Its one-pool feed, else its feed with several pools; in each case quoted in the index's quote first, then SOL |

A one-pool component is copied into the index, unless its pool is read as a sampled interval: that history would start empty in a new index, and `UNPRICEABLE` names it. A component with several pools is read through its own published price: it must be active, use no sampled pools, and be quoted in the index's quote or in SOL; otherwise `COMPOSITE_CHILD_MULTI_ROW` names it.

| `createIndex` option | Meaning |
|---|---|
| `ticker` | The index ticker (required): 1 to 12 characters, `A-Z` and `0-9` |
| `components` | `{ [tickerFeedOrMint]: quantity }`: each component and its quantity in the basket |
| `quote` | `"USDC"` (default) or `"SOL"`. A USDC index converts SOL-quoted components. |
| `dryRun`, `onStep`, `after`, `via` | As in `createFeed` |

Every component needs a fresh price when the index is created; otherwise the creation stops with `UNPRICEABLE` before the index is written. Call again with `after: error.signatures` once each component prices: the COLA already bought is reused.

### Large indexes

A transaction holds at most 64 accounts, 64 instructions, 4,096 bytes and 1,400,000 compute units.

- When creating the index and its first price do not fit one transaction, the first price gets its own step and approval (`dryRun` shows it in `accounts.mode`: `"single"` or `"split"`). An index with a several-pool component is always created this way.
- Several-pool components that do not fit the index's transaction are refreshed first, in `child-price` steps. The index price must then land within 64 slots, about 25 seconds, of theirs; a slower approval is asked again.
- A component priced from a current point is refreshed in the index's own transaction, at creation and at every refresh.
- An index whose refresh cannot fit one transaction is refused with `TRANSACTION_TOO_LARGE`, naming the component to remove, before anything is bought.

An index price's `slot` is the slot of its oldest component price, and its `validUntilSlot` ends no later than its components' own.

## Which wallet can I pass?

`wallet` takes a 64-byte secret key (a CLI key file's JSON array, a `Uint8Array` or base58), a web3.js `Keypair`, a WebCrypto Ed25519 `CryptoKeyPair`, a `@solana/kit` signer, or a Wallet Standard wallet (wallet-adapter: `useWallet().wallet`). `mimir.route` says how it creates: `"wallet"` when it signs Transaction v1 itself, `"session"` otherwise.

### Wallets that sign only legacy transactions

A Wallet Standard wallet that signs only legacy transactions creates through a session wallet. The SDK switches to it on its own; `via: "session"` asks for it with a Wallet Standard wallet that signs both.

1. The SDK makes a temporary session wallet and keeps its key in `sessionStore`: IndexedDB in a browser, or the store you pass to `new Mimir({ sessionStore })` (`memorySessionStore()` keeps it in memory).
2. Your wallet approves one SOL transfer to it, at most 1 SOL. `createFeed({ mint, via: "session", dryRun: true })` returns the amount as `session.depositLamports`. If the COLA price rises before the purchase, your wallet approves one more transfer for the difference; refusing it refunds the session.
3. The session wallet buys the COLA, creates the feed and records its first price.
4. It gives the feed an 8004 agent identity, a Metaplex Core asset, and sends that asset to your wallet: the feed is yours. `agentUri(feed)` sets the identity's link.
5. It sends what is left back to your wallet: the SOL (`returnedLamports`) and the COLA, which it burns instead when your wallet has no COLA account and the amount is worth less than opening one.

Pass the dry run back as `sessionApproval.selection`, with the `maxRefreshFeeLamports` and `reducedSecurity` you approved: the session creates its pools and recipes, and refuses another selection with `REVIEW_CHANGED` before the transfer. Without it, the session holds to its own first check.

`mimir.resumeSessions()` finishes or refunds every interrupted session in the store; a refund needs no signature. `resumeSession(address)` does one.

## Resume after an interruption

If a creation stops after the COLA purchase (declined approval, network drop), the error carries `signatures`. Pass them back as `after`: the COLA already bought is reused. A new creation without `after` buys its own COLA.

```ts
import { Mimir, MimirError } from "@quantulabs/mimir-sdk";
declare const wallet: unknown;
const mimir = new Mimir({ wallet, rpc: process.env.SOLANA_RPC_URL }), mint = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
try {
  await mimir.createFeed({ mint });
} catch (e) {
  if (e instanceof MimirError && e.signatures?.length) await mimir.createFeed({ mint, after: e.signatures });
  else throw e;
}
```

## Server + browser: build on the server, sign in the browser

The server holds the RPC and no secret. It returns each step unsigned; the browser signs it and posts it back.

```text
 browser (wallet)                         your server (rpc)
   │ { mint, skipSend: true, payer }  ──▶   │
   │                                  ◀──   │ { state: "sign", step }
   │ mimir.sign(step)                       │
   │ { …, resume, signed }            ──▶   │
   │                                  ◀──   │ next step, or { state: "ready" }
```

```ts
import { Mimir, type ServerStep } from "@quantulabs/mimir-sdk";
declare const post: (body: object) => Promise<ServerStep>;
declare const wallet: unknown;
const server = new Mimir({ rpc: process.env.SOLANA_RPC_URL }); // no wallet, no secret
export const handle = (body: Parameters<typeof server.createFeed>[0] & { skipSend: true; payer: string }) => server.createFeed(body);
const mimir = new Mimir({ wallet }), mint = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
let r = await post({ mint, skipSend: true, payer: mimir.address });
while (r.state === "sign") r = await post({ mint, skipSend: true, payer: mimir.address, resume: r, signed: await mimir.sign(r.step) });
```

- Each step is JSON: no secret, no RPC URL.
- The server checks the signed transaction against the step before sending it: any change beyond the network fee and the wallet's safety checks gives `REVIEW_CHANGED`.
- A step calls only the creation programs: Mimir, compute budget, System, SPL Token, Token-2022, associated token, Jupiter and Memo.
- One call can wait up to 120 s for `finalized`: give the endpoint a longer timeout, and one call at a time per payer.

To resume, pass the error's `signatures` back as `resume.after`:

```ts
import { MimirError, type ServerStep } from "@quantulabs/mimir-sdk";
declare const post: (body: object) => Promise<ServerStep>;
declare const r: ServerStep, e: unknown, mint: string, payer: string;
if (e instanceof MimirError && e.signatures) await post({ mint, skipSend: true, payer, resume: { ...r, after: e.signatures } });
```
