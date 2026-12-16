# Mimir SDK

TypeScript SDK for [Mimir](https://mimirfeeds.io/docs/), the Solana oracle that computes token and index prices onchain from liquidity pools.

Mimir reads the pool accounts of Raydium, Orca, Meteora and PumpSwap and writes the price to a feed account. Anyone can refresh a feed, and a program can refresh it inside its own transaction, so it acts on a price computed in that same transaction. You can create a feed for any token that has a pool, or an index that combines several feeds. Mimir is in public beta on mainnet.

![Liquidity pools feed the Mimir program, which computes the price onchain. Your app reads it with the SDK or the API; your program refreshes and reads it in the same transaction.](docs/assets/how-it-works.svg)

## Install

```bash
npm install @quantulabs/mimir-sdk
```

Node.js 20.18 or later, or any browser bundler. The examples are ESM; `require` works too.

## What do you want to do?

| I want to… | Wallet | Go to |
|---|:-:|---|
| Read a price | no | [Read a price](#read-a-price) |
| Follow prices live | no | [Follow prices live](#follow-prices-live) |
| Use a price in my Solana program | fee payer | [Use a price in a transaction](#use-a-price-in-a-transaction) |
| Create a feed for a token | yes | [Create a feed](#create-a-feed) |
| Create an index | yes | [Create an index](#create-an-index) |

The step-by-step guide is [docs/QUICKSTART.md](./docs/QUICKSTART.md).

## Read a price

Read the feed accounts through your own RPC:

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir({ rpc: process.env.SOLANA_RPC_URL });
const sol = await mimir.price("SOL");
console.log(sol.price, sol.slot, sol.confidenceBps); // e.g. 96.75 463266644n 1
```

`rpc` is the full URL of a Solana RPC endpoint, with its API key if your provider gives one (`https://mainnet.helius-rpc.com/?api-key=YOUR_KEY`, `https://solana-mainnet.g.alchemy.com/v2/YOUR_KEY`, …). With `rpc`, every read and every transaction goes through that RPC only.

Or let the free Mimir API read them for you. It needs no key and works from a browser:

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir();
const sol = await mimir.price("SOL");
console.log(sol.price, sol.slot, sol.confidenceBps); // e.g. 96.75 463266644n 1
```

Without `rpc`, transactions go to Solana's public RPC, which is rate-limited and refuses browsers: pass your own `rpc` to send them.

`price(tickerOrAddress)` takes a ticker (any case) or a feed address; `prices(list)` reads several, in input order.

| Field | Meaning |
|---|---|
| `ticker`, `kind`, `address` | The ticker, `"token"` or `"index"`, and the feed account address (what a program reads) |
| `price` | The price **in USDC**, SOL-quoted feeds included; `null` when the feed has no usable price, with `reason` |
| `quote` | The quote token of the feed's pools (`quote?.symbol` is `"USDC"` or `"SOL"`) |
| `confidenceBps`, `dispersionBps` | Confidence, and spread between pools, in basis points |
| `slot`, `updatedAt` | The slot whose pool states produced the price (anyone can replay it), and its Unix time |
| `token`, `sources`, `score`, `components` | From the API only: the token, the pools read, their score out of 100, an index's components |

The exact onchain fields (`priceX64`, `status`, `generation`) come from `getPrice` in [`/advanced`](./docs/QUICKSTART.md#3-read-the-exact-onchain-price).

## Follow prices live

`watch` calls you back with each price, every 5 seconds by default (`{ intervalMs }`, minimum 2,000). It returns `stop()`.

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir({ rpc: process.env.SOLANA_RPC_URL });
const stop = mimir.watch(["SOL", "TSLAX"], (p) => console.log(p.ticker, p.price, p.quote?.symbol), (e) => console.error(e.code));
setTimeout(stop, 60_000);
```

Errors go to the third argument; one with `retry: "never"` stops the watch.

## Use a price in a transaction

Put a Mimir refresh just before your own instruction, in the same transaction: your program then reads a price computed in that transaction. This path always reads the chain through an RPC, yours or Solana's public one.

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir({ wallet, rpc: process.env.SOLANA_RPC_URL });
const { signature, slot } = await mimir.sendWithFreshPrice("SOL", [yourInstruction]);
// one Transaction V1: compute budget, the SOL refresh, then yourInstruction
```

- `sendWithFreshPrice` builds one Transaction V1, simulates it, has the wallet sign it, sends it and waits for `confirmed`. Several feeds: `sendWithFreshPrice(["SOL", "WIF"], [ix])` puts the refreshes in that order, then your instructions. Instructions can be `@solana/kit` or `@solana/web3.js`.
- Wallet elsewhere (browser, server): `mimir.buildWithFreshPrice(feeds, ixs, { payer })` returns the unsigned transaction, `mimir.sign(step)` signs it where the wallet is, and you send the signed wire through your RPC.
- Your own transaction: `mimir.withFreshPrice(feeds, ixs)` returns the instructions to put in it. Both cover one transaction: for an index refresh that needs several, use `sendWithFreshPrice`.
- A refresh that publishes pays the Mimir refresh fee set onchain, from the payer. The SDK signs the current fee as a maximum; if the fee rises before the transaction lands, the program refuses it and you rebuild it.
- An index whose components have several pools refreshes those component feeds first. When they do not all fit in one transaction, `sendWithFreshPrice` has the wallet approve every transaction up front, sends the component refreshes, then yours within the index's window (64 slots for a new index). `withFreshPrice` and `buildWithFreshPrice` refuse that case.
- An Orca feed's decimals are set by its creator: `getFeedInfo(feed).untrusted` (`/advanced`) flags an Orca feed, or an index with an Orca component, whose decimals differ from its mints'.

Your program checks the feed account, the refresh just before it and the price's freshness: [docs/ONCHAIN.md](./docs/ONCHAIN.md).

## Create a feed

`createFeed` creates a feed for any token mint, with its first price. It needs `rpc`: the SDK finds the pools and sends through it.

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
import { readFileSync } from "node:fs";
const mimir = new Mimir({ wallet: JSON.parse(readFileSync("wallet.json", "utf8")), rpc: process.env.SOLANA_RPC_URL });
const feed = await mimir.createFeed({ mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm" }); // WIF
console.log(feed.ticker, feed.price.price, feed.feed);
```

The SDK finds the token's pools on your RPC, checks them onchain and picks the set the Mimir App would. The ticker comes from the token's symbol. Creation burns COLA to claim the ticker; the SDK buys it with SOL in its own step. `wallet` is any signer of Transaction V1: a secret key or web3.js `Keypair`, a `@solana/kit` signer, or in a browser a Wallet Standard wallet (wallet-adapter: `useWallet().wallet`).

To price the token from pools you choose, pass `pools` and their `quote`:

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir({ wallet, rpc: process.env.SOLANA_RPC_URL });
const feed = await mimir.createFeed({
  mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", // WIF
  pools: ["EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx"], // Raydium WIF/SOL
  quote: "SOL",
  ticker: "MYWIF",
});
```

`dryRun: true` returns the plan and its live cost. It needs no wallet and signs nothing. `steps` lists the wallet approvals.

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir({ rpc: process.env.SOLANA_RPC_URL });
const plan = await mimir.createFeed({ mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", dryRun: true });
console.log(plan.ticker, plan.steps.map((s) => s.kind), plan.tariffCola, plan.totalLamports);
```

Costs, every option, resuming an interrupted creation, wallets that sign only legacy transactions, and the server + browser split: [docs/CREATE.md](./docs/CREATE.md).

## Create an index

`createIndex` creates a weighted basket of 1 to 5 existing feeds, with its first price. Give each component by ticker, feed address or mint, with its quantity in the basket.

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir({ wallet, rpc: process.env.SOLANA_RPC_URL });
// 1. a missing component: a feed with one pool
const wif = await mimir.createFeed({ mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", pools: ["EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx"], quote: "SOL" });
// 2. the index, from its components and their quantities
const index = await mimir.createIndex({ ticker: "MYINDEX", components: { [wif.ticker]: 1, MRVL: 1, INTC: 1 } });
console.log(index.ticker, index.price.price);
```

A component with one pool is copied into the index; a component with several pools is read through its own published price. How components are resolved and refreshed: [docs/CREATE.md](./docs/CREATE.md#index-components).

## Errors

Every error is a `MimirError` with `code`, `retry` and `hint`. `retry` is `"now"`, `"later"`, `"after-refresh"` or `"never"`. Every code and what to do: [docs/ERRORS.md](./docs/ERRORS.md).

## More

| | |
|---|---|
| Step-by-step guide | [docs/QUICKSTART.md](./docs/QUICKSTART.md) |
| Creating feeds and indexes | [docs/CREATE.md](./docs/CREATE.md) |
| Reading a price in a program | [docs/ONCHAIN.md](./docs/ONCHAIN.md) |
| Errors | [docs/ERRORS.md](./docs/ERRORS.md) |
| Lower-level entry points (`/advanced`, `/v1`, `/beta`) | [docs/ADVANCED.md](./docs/ADVANCED.md) |
| Program id (mainnet) | `hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR` |
| Docs, API, App | https://mimirfeeds.io/docs/ · https://api.mimirfeeds.io · https://app.mimirfeeds.io |
| Consumer programs | https://github.com/QuantuLabs/mimir-cookbook |
| License | [Apache-2.0](./LICENSE) |
