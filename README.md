# Mimir SDK

TypeScript SDK for [Mimir](https://mimirfeeds.io/docs/), a Solana oracle that computes token and index prices on chain from liquidity pools.

> [!NOTE]
> **Beta.** The Mimir program and this SDK have had internal reviews only, no external audit yet. Size what you put at risk accordingly.

## How it works

![Liquidity pools feed the Mimir program, which computes the price on chain. Your app reads it with the SDK or the API; your program refreshes and reads it in the same transaction.](docs/assets/how-it-works.svg)

- Each **feed** stores its latest price in a feed account on Solana.
- A **refresh** instruction recomputes that price from the pools. Anyone can send it.
- A program that needs a current price puts the refresh in its own transaction, just before the instruction that reads the feed.

<details>
<summary>Words used in this README</summary>

| Word | Meaning |
|---|---|
| feed, token feed | One token's price, from its liquidity pools (`kind: "token"`). |
| index | A weighted basket of token feeds (`kind: "index"`). |
| ticker | The feed's short name, such as `SOL` or `WIF`. |
| feed address | The base58 address of the feed account. |
| COLA | The token burned to claim a ticker when a feed is created. The SDK buys it for you with SOL. |

</details>

## Install

```bash
npm install @quantulabs/mimir-sdk
```

| Requirement | |
|---|---|
| Node.js | 20.18 or later |
| Browser | any bundler: the root entry uses no Node built-in |
| Module format | the examples are ESM (`.mjs`, or `"type": "module"`) |

## What do you want to do?

| I want to… | Needs a wallet | Needs an `rpc` | Go to |
|---|:-:|:-:|---|
| Read a price | no | optional (recommended) | [Read a price](#read-a-price) |
| Follow prices live | no | optional (recommended) | [Follow prices live](#follow-prices-live) |
| Use a price in my Solana program | yes (fee payer) | yes | [Use a price in a program](#use-a-price-in-a-program) |
| Create a feed for a token | yes | yes | [Create a feed](#create-a-feed) |
| Create an index | yes | yes | [Create an index](#create-an-index) |

Not sure what to put in `rpc`? See [What do I put in `rpc`?](#what-do-i-put-in-rpc).

## Read a price

Two ways, same call: read the feed account on chain through your RPC, or ask the free Mimir API.

### From the chain, through your RPC

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir({ rpc: process.env.SOLANA_RPC_URL });
const sol = await mimir.price("SOL");
console.log(sol.price, sol.slot, sol.confidenceBps); // e.g. 96.75 463266644n 1
```

### Through the free Mimir API (no setup)

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir();
const sol = await mimir.price("SOL");
console.log(sol.price, sol.slot, sol.confidenceBps); // e.g. 96.75 463266644n 1
```

> [!TIP]
> The price is computed and stored on chain, in the feed account. Any RPC can read it and check it; no Mimir server is involved. The API is a convenience on top.

| Source | Trust | When to use |
|---|---|---|
| `new Mimir({ rpc })` | The chain itself, read through your RPC | Production, servers, anything that must not depend on Mimir |
| `new Mimir()` | Mimir's indexer, which reads the same accounts | Quick tests, prototypes; adds `token`, `sources`, `score` and `components` |
| `getPrice` in [`/advanced`](./docs/ADVANCED.md) | The chain, with the exact on-chain fields | Checking status, bounds and validity before you act |

### What you get

| Field | Meaning |
|---|---|
| `ticker` | The feed's ticker, e.g. `"SOL"` |
| `kind` | `"token"` or `"index"` |
| `address` | The feed account address (what a program reads) |
| `price` | The price **in USDC**, also for a feed whose pools are quoted in SOL. `null` when the feed cannot be priced. |
| `reason` | Why `price` is `null` |
| `quote` | The quote token of the feed's pools (`quote?.symbol` is `"USDC"` or `"SOL"`) |
| `confidenceBps`, `dispersionBps` | Confidence, and spread between sources, in basis points |
| `slot` | The Solana slot whose pool states produced the price: anyone can replay it |
| `updatedAt` | Unix seconds of the price |
| `token` | Token feeds: `{ mint, symbol, name }` |
| `sources` | Token feeds: the pools read, each with its venue and `liquidityUsdc` |
| `score` | Token feeds: `{ value, band }`, the pools' score out of 100 |
| `components` | Indexes: each component feed and its weight (0 to 1) |

<details>
<summary>More about reading</summary>

- `price(tickerOrAddress)` takes a ticker (case-insensitive) or a feed address. `prices(list)` returns several, in input order.
- Fields the API cannot fill are `null`, for example `token.symbol` or a component's `weight` without a price.
- With `rpc`, `mimir.mode` is `"rpc"` and nothing goes to the Mimir API; `token`, `sources`, `components` and `score` are then absent. Without it, `mimir.mode` is `"api"` (`https://api.mimirfeeds.io`).
- An unreachable API is an error with the hint « pass your own rpc ». The SDK never switches to another endpoint on its own.
- Exact on-chain fields (`priceX64`, `status`, `generation`): `getPrice` in [`/advanced`](./docs/ADVANCED.md).

</details>

## Follow prices live

`watch` calls you back with each price, every 5 seconds by default. It reads like `price`: through your `rpc` if you pass one, else the Mimir API.

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir({ rpc: process.env.SOLANA_RPC_URL });
const stop = mimir.watch(["SOL", "TSLAX"], (p) => console.log(p.ticker, p.price, p.quote?.symbol));
setTimeout(stop, 60_000);
```

### What you get

| | |
|---|---|
| Callback argument | One price object per feed per tick, as in [Read a price](#read-a-price) |
| Return value | `stop()`: call it to end the watch |
| Interval | `watch(feeds, onPrice, onError, { intervalMs })`, default 5,000 ms, minimum 2,000 ms |
| Requests | One batch request per tick |
| Errors | Passed to `onError`. A `MimirError` with `retry: "never"` stops the watch. |

## Use a price in a program

Put a Mimir refresh just before your own instruction, in the same transaction. Your program then reads a price computed in that transaction.

This path always reads the chain through an RPC: the `rpc` you pass, or Solana's public RPC if you pass none (rate-limited, refused from browsers). It never uses the Mimir API.

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
import { Transaction } from "@solana/web3.js";
const mimir = new Mimir({ wallet, rpc: process.env.SOLANA_RPC_URL });
const tx = new Transaction().add(...await mimir.withFreshPrice("SOL", [yourInstruction]));
// sign and send tx: your program reads the SOL feed account after the refresh
```

### What you get

| | |
|---|---|
| Return value | An instruction array: a compute-budget instruction, the refreshes in the order you gave, then your instructions |
| Between refresh and your instruction | Nothing |
| Fee payer | The wallet, or `withFreshPrice(feeds, ixs, { payer })` without a wallet |
| Mimir fee | None for a token feed refresh. An index refresh that records a new price pays a refresh fee in SOL. |

> [!TIP]
> Several feeds: pass an array, `withFreshPrice(["SOL", "WIF"], [ix])`. With web3.js instructions you build yourself, use `refreshInstructions` from [`/advanced`](./docs/ADVANCED.md).

### Read the price onchain

Your program must check the feed itself. The cookbook's Pinocchio program, [`programs/mimir-cookbook/src/lib.rs`](https://github.com/QuantuLabs/mimir-cookbook/blob/main/programs/mimir-cookbook/src/lib.rs), does exactly this for a token feed: start from it.

```text
 your program's checks, in order
 ─────────────────────────────────────────────────────────────
 1. Owner      feed account owned by the Mimir program, not a signer
 2. Pin        same (feed, generation) as when you first bound it
 3. Refresh    the k instructions just before yours are Mimir refreshes
 4. Fresh      status OK and valid_from ≤ current slot ≤ valid_until
 5. Bound      use the bound that protects you (e.g. the lower bound for collateral)
```

<details>
<summary>Each check in detail</summary>

1. **Owner and identity.** The feed account is owned by the Mimir program (`hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR`) and is not a signer. A token feed starts with `MIMIRSNP`. Its address is the PDA `["feed_snapshot", feed_id]` of the Mimir program, with `feed_id` the 32 bytes at offset 16.
2. **Pin.** When you first bind a feed, store `(feed, generation)`; both come from `getPrice` in `/advanced`. Refuse any other feed later.
3. **Refresh in this transaction.** Load the Instructions sysvar. With k feeds, the instructions at relative positions −k..−1 are Mimir refreshes, in the order given to `withFreshPrice`. For a token feed: program id = Mimir, first data byte = `89`, account 0 = the feed.
4. **Fresh now.** Read `Clock::get()?.slot`. Accept the price only if the revision is non-zero, the status byte is `0`, the quote status is `0`, the routeability byte is below `4`, `valid_from_slot ≤ slot ≤ valid_until_slot`, and the lower bound is non-zero. Otherwise refuse (the cookbook returns `NOT_FRESH`).
5. **Use the bound that protects you.** The cookbook lender values collateral at the lower bound (Q64.64).

An index refresh is `87`, with the index at account 1 (account 0 = the payer). Its account layout differs and is not documented yet; the cookbook has no index consumer yet.

</details>

<details>
<summary>Token feed account offsets</summary>

As the cookbook reads them ([`lib.rs#L61-L80`](https://github.com/QuantuLabs/mimir-cookbook/blob/main/programs/mimir-cookbook/src/lib.rs#L61-L80)). Integers are little-endian.

| Field | Offset | Size | Type |
|---|--:|--:|---|
| magic `MIMIRSNP` | 0 | 8 | bytes |
| feed_id | 16 | 32 | address |
| revision | 96 | 8 | u64 |
| status | 104 | 1 | u8 |
| routeability | 105 | 1 | u8 |
| valid_from_slot | 116 | 8 | u64 |
| valid_until_slot | 124 | 8 | u64 |
| lower bound | 216 | 16 | u128 Q64.64 |
| upper bound | 232 | 16 | u128 Q64.64 |
| quote status | 257 | 1 | u8 |

The full layout lives in the SDK's `src/v1/layout/classic.ts`. Until a Rust consumer crate ships, copy the offsets from the cookbook program's `feed` module rather than writing your own. An Anchor program applies the same checks.

</details>

## Create a feed

`createFeed` creates a price feed for any token mint, with its first price, in two wallet approvals.

> [!IMPORTANT]
> Creating a feed needs an `rpc` ([what to put there](#what-do-i-put-in-rpc)). Pool discovery through the Mimir API is not available.

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
import { readFileSync } from "node:fs";
const mimir = new Mimir({ wallet: JSON.parse(readFileSync("wallet.json", "utf8")), rpc: process.env.SOLANA_RPC_URL });
const feed = await mimir.createFeed({ mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm" }); // WIF; 2 approvals
console.log(feed.ticker, feed.price.price, feed.price.address);
```

In a browser, pass the connected wallet instead: `new Mimir({ wallet, rpc })` ([which wallets](#which-wallet-can-i-pass)).

By default the SDK finds the token's pools on your RPC and picks the set the Mimir App would. That set can hold several pools.

### Choose the pools yourself

Pass `pools` to price the token from the pools you name, and nothing else.

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir({ wallet, rpc: process.env.SOLANA_RPC_URL });
const MINT = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm"; // WIF
const POOL_ADDRESS = "EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx"; // Raydium AMM v4 WIF/SOL
const feed = await mimir.createFeed({ mint: MINT, pools: [POOL_ADDRESS], quote: "SOL", ticker: "MYTOKEN" });
console.log(feed.ticker, feed.feed);
```

| Rule | |
|---|---|
| Every pool must hold the mint | Otherwise `NOT_FOUND`: « … is not a pool of … » |
| `quote` | The quote of your pools, `"USDC"` (default) or `"SOL"`. Prices are returned in USDC either way. |
| Without `pools` | The SDK picks, possibly several pools |

> [!NOTE]
> A feed meant to be an [index](#create-an-index) component must have exactly one pool: create it with `pools: [onePool]`.

### What you get

| Field | Meaning |
|---|---|
| `state` | `"ready"`: the feed exists and has its first price |
| `ticker` | The ticker claimed, e.g. `"WIF"` |
| `feed` | The feed account address |
| `price` | The first price, as in [Read a price](#read-a-price) |
| `signatures` | Each step's `{ kind, signature, slot }` |
| `cost` | What the wallet spent, `{ sol, lamports }` |

### What happens

```text
 createFeed({ mint })
   │
   ├─ find the token's symbol, refuse it if it already has a feed  (FEED_EXISTS)
   ├─ find its pools on your RPC, check each on chain, pick the set
   ├─ pick the first free ticker: WIF, WIF1 … WIF19
   │
   ├─ approval 1   buy-cola       buys the ticker's COLA with SOL
   └─ approval 2   create+price   creates the feed, records its first price
                                  └─ waits for "finalized" → { state: "ready", … }
```

### Check the cost first

`dryRun: true` returns the plan and the live cost. It needs no wallet and signs nothing.

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir({ rpc: process.env.SOLANA_RPC_URL });
const plan = await mimir.createFeed({ mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", dryRun: true });
console.log(plan.ticker, plan.steps.map((s) => s.kind), plan.tariffCola, plan.totalLamports);
```

| Field | Meaning |
|---|---|
| `ticker` | The ticker the creation would claim |
| `steps` | Each step's `kind` (`"buy-cola"`, `"create+price"`) and cost |
| `tariffCola` | The ticker fee, in COLA. The `buy-cola` step buys it with SOL. |
| `totalLamports` | The SOL for rent and network fees, **without** the ticker fee |
| `warnings` | Anything worth reading before you create |

> [!NOTE]
> **Costs.** All fees are set on chain by the protocol admin and read at each creation, so this README quotes no amount: run a dry run. A shorter ticker costs more. Feed rent stays locked: feeds cannot be closed. Token feed refreshes carry no Mimir fee.

<details>
<summary>All <code>createFeed</code> options</summary>

| Option | Meaning |
|---|---|
| `mint` | The token mint to price (required) |
| `ticker` | Your own ticker instead of the automatic one |
| `quote` | `"USDC"` or `"SOL"`: only use pools with that quote. By default, USDC pools unless the SOL pools score at least 5 higher. |
| `pools` | Your own pool addresses; each must hold the mint. Default: the SDK's pick, possibly several pools. |
| `recipe` | Override the pricing recipe per pool |
| `require` | `"market-grade"` or `{ minScore }`: refuse a weaker pool set (`NO_POOL`) |
| `variant` | `"new"`: create another feed even if the token has one |
| `onStep` | Awaited progress events. `prepared` means « approve step `index` of `of` in your wallet ». |
| `after` | Resume an interrupted creation (below) |
| `dryRun` | Return the plan and cost; send nothing |
| `skipSend`, `payer`, `resume`, `signed` | Server + browser split (below) |

Display name, image and categories are managed in the [Mimir App](https://app.mimirfeeds.io).

</details>

### Which wallet can I pass?

| `wallet` value | Typical use |
|---|---|
| A 64-byte secret key: Solana CLI key file parsed as JSON, a `Uint8Array`, or a base58 string | Scripts, servers |
| A web3.js `Keypair` | Scripts, servers |
| A WebCrypto Ed25519 `CryptoKeyPair` | Servers, workers |
| A `@solana/kit` signer | Kit-based code |
| A Wallet Standard wallet | Browser apps |
| A wallet-adapter wallet: `useWallet().wallet` | React browser apps |
| `{ address, sign(step) }` | Your own signer |

> [!WARNING]
> Mimir create transactions are Transaction v1. A wallet that cannot sign them is refused with `WALLET_UNSUPPORTED`. With wallet-adapter, pass `useWallet().wallet`, not the legacy adapter.

A secret key stays inside the instance: `JSON.stringify(mimir)` prints only `{ mode, cluster, address }`.

### Resume after an interruption

If a creation stops after the COLA purchase (declined approval, network drop), the error carries `signatures`. Pass them back as `after`: the COLA already bought is reused.

```ts
import { Mimir, MimirError } from "@quantulabs/mimir-sdk";
declare const wallet: unknown;
const mimir = new Mimir({ wallet, rpc: process.env.SOLANA_RPC_URL }), mint = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
try {
  await mimir.createFeed({ mint });
} catch (e) {
  if (e instanceof MimirError && e.signatures?.length) await mimir.createFeed({ mint, after: e.signatures });
}
```

> [!TIP]
> Save `signatures` if you want to resume later. A new creation without `after` always buys its own COLA.

<details>
<summary>Server + browser: build on the server, sign in the browser</summary>

The server holds the RPC and no secret. It returns each step unsigned; the browser signs it and posts it back.

```mermaid
sequenceDiagram
  participant B as Browser (wallet)
  participant S as Your server (rpc)
  B->>S: { mint, skipSend: true, payer }
  S-->>B: { state: "sign", step }
  B->>B: mimir.sign(step)
  B->>S: { ..., resume, signed }
  S-->>B: next step, or { state: "ready" }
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

- Each step is JSON-safe: no secret, no RPC URL.
- The server re-checks the signed transaction against the step. Any change beyond the network fee is `REVIEW_CHANGED`, and nothing is sent.
- It relays only the creation programs (Mimir, compute budget, system, SPL Token, Token-2022, associated token, Jupiter, Memo).
- One call can wait up to 120 s for `finalized`. Give the endpoint a longer timeout and cap its concurrency per payer.

To resume a split creation, pass the error's `signatures` back as `resume.after`:

```ts
import { MimirError, type ServerStep } from "@quantulabs/mimir-sdk";
declare const post: (body: object) => Promise<ServerStep>;
declare const r: ServerStep, e: unknown, mint: string, payer: string;
if (e instanceof MimirError && e.signatures) await post({ mint, skipSend: true, payer, resume: { ...r, after: e.signatures } });
```

</details>

## Create an index

`createIndex` creates a basket of existing feeds, with its first price.

### Index components

| | |
|---|---|
| What a component is | An existing **classic feed** (a token feed): give its ticker, its feed address or its mint |
| Pools | For now each component must be a **single-pool** classic feed |
| Missing feed | Create it first with `createFeed({ mint, pools: [onePool] })` |
| With a mint | The SDK looks for that mint's one-pool classic feed, USDC-quoted first, then SOL |

The flow, in two steps:

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir({ wallet, rpc: process.env.SOLANA_RPC_URL });
// 1. each missing component: a classic feed with one pool
const mine = await mimir.createFeed({ mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", pools: ["EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx"], quote: "SOL" });
// 2. the index, from its components' tickers
const basket = await mimir.createIndex({ ticker: "MYINDEX", components: { [mine.ticker]: 1, MRVL: 2 } });
console.log(basket.ticker, basket.price.price);
```

An index of existing single-pool feeds is one call:

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
import { readFileSync } from "node:fs";
const mimir = new Mimir({ wallet: JSON.parse(readFileSync("wallet.json", "utf8")), rpc: process.env.SOLANA_RPC_URL });
const index = await mimir.createIndex({ ticker: "CHIPS", components: { MRVL: 1, INTC: 1, SKHY: 1 } });
console.log(index.ticker, index.price.price);
```

### What you get

The same result as [Create a feed](#create-a-feed): `{ state: "ready", ticker, feed, price, signatures, cost }`.

| Option | Meaning |
|---|---|
| `ticker` | The index ticker (required) |
| `components` | Each component (ticker, feed address or mint of a single-pool classic feed) and its quantity in the basket |
| `quote` | `"USDC"` (default) or `"SOL"` |
| `dryRun` | Return the plan and cost, with `activationFeeLamports`; send nothing |
| `onStep`, `after` | As in `createFeed` |

## What do I put in `rpc`?

`rpc` is the **full HTTPS URL of a Solana RPC endpoint**. If your provider gives you an API key, it usually goes inside that URL.

| Provider | URL format |
|---|---|
| Solana public | `https://api.mainnet-beta.solana.com` (rate-limited, refused from browsers) |
| Helius | `https://mainnet.helius-rpc.com/?api-key=YOUR_KEY` |
| Alchemy | `https://solana-mainnet.g.alchemy.com/v2/YOUR_KEY` |
| QuickNode | `https://YOUR-ENDPOINT.solana-mainnet.quiknode.pro/YOUR_TOKEN/` |

Keep the URL in an environment variable and pass it as is:

```bash
export SOLANA_RPC_URL="https://mainnet.helius-rpc.com/?api-key=YOUR_KEY"
```

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir({ rpc: process.env.SOLANA_RPC_URL });
console.log(mimir.mode, (await mimir.price("SOL")).price); // "rpc" 96.75 when SOLANA_RPC_URL is set
```

> [!WARNING]
> **The URL is a secret when it contains a key.** Never commit it. In a browser app, anyone can read it in the network tab: use a key restricted to your domain, or your own proxy.

### When do I need an `rpc`?

| Task | `rpc` |
|---|---|
| Read prices (`price`, `prices`, `watch`) | optional, recommended: with it you read the chain; without it, the free Mimir API answers |
| Create a feed or an index | **required** |
| Use a price on chain (`withFreshPrice`) | **required** |
| Anything that sends a transaction from a browser | **required**: the public RPC answers 403 to web pages |

### What changes with an `rpc`

| | No `rpc` | `new Mimir({ rpc })` |
|---|---|---|
| Reads | The Mimir API (`https://api.mimirfeeds.io`) | The feed accounts on your RPC; nothing goes to the Mimir API |
| Transactions | Solana's public RPC | Your RPC |
| `mimir.mode` | `"api"` | `"rpc"` |

<details>
<summary>Other options of <code>new Mimir()</code></summary>

| Option | Meaning |
|---|---|
| `rpc` | Your Solana RPC URL (above) |
| `wallet` | Signs creation steps and pays fees; omit for read-only ([which wallets](#which-wallet-can-i-pass)) |
| `cluster` | `"mainnet"` (default) or `"devnet"`. Devnet needs your `rpc`; Mimir has no published devnet deployment yet. |
| `api` | Advanced: another Mimir API base URL, for self-hosting or tests |
| `buildSwap` | Advanced: another route for the COLA purchase (default: Jupiter's keyless swap build) |

</details>

## Errors

Every error is a `MimirError` with `code`, `message`, a `hint`, and `retry`:

| `retry` | What to do |
|---|---|
| `"now"` | Rebuild from fresh reads and try again |
| `"later"` | The service is busy; wait (see `Retry-After`) and try again |
| `"after-refresh"` | Put the Mimir refresh before your instruction in the same transaction |
| `"never"` | Retrying will not help; fix the input |

| Code | Meaning | What to do |
|---|---|---|
| `NO_WALLET` | A write without a wallet, or a browser wallet not connected | Pass `wallet`, or connect it first |
| `WALLET_UNSUPPORTED` | Unknown wallet shape, or no Transaction v1 signing | Use a [supported wallet](#which-wallet-can-i-pass) |
| `WALLET_REJECTED` | The wallet declined; nothing was sent for this step | Ask again, with `after: error.signatures` |
| `REVIEW_CHANGED` | The wallet edited the transaction; nothing was sent | Use a wallet that signs as is |
| `EXPIRED` | The approval was too slow | Call again with `after: error.signatures` |
| `PENDING` | A step was sent and its outcome is unknown | Call again with `after: error.signatures`; the COLA bought is reused |
| `NOT_FOUND` | Unknown feed or ticker, a mint that is not a token, or a pool that does not hold the mint | Check the ticker, address, mint or pools |
| `COMPOSITE_CHILD_MULTI_ROW` | An index component is a classic feed with several pools, and its mint has no single-pool feed | Create one: `createFeed({ mint, pools: [onePool] })`, then use it |
| `FEED_EXISTS` | The token already has a feed (`error.feeds`) | Use that feed, or pass `variant: "new"` |
| `NO_POOL` | No eligible pool, or no pool set meets `require` | Pass `pools`, or relax `require` |
| `UNPRICEABLE` | The pools cannot make a price right now | Try later, or choose other pools |
| `TICKER_TAKEN` | The ticker, or all 20 automatic candidates, are claimed | Pass another `ticker` |
| `INSUFFICIENT_SOL` | The payer cannot fund this step and the next | Fund the wallet; a dry run gives the cost |
| `INVALID_INPUT` | A bad argument, e.g. an `rpc` that is not an http(s) URL, or an index component that is not a live classic feed | Fix the argument; create the missing component feed first |
| `RATE_LIMITED`, `CAPACITY`, `UPSTREAM_UNAVAILABLE`, `RPC` | The API or the RPC is unavailable | Wait for `Retry-After`; pass your own `rpc` |

> [!TIP]
> `MimirError.from(error)` turns any failed send or simulation into a `MimirError`, including Mimir program errors.

## More

| | |
|---|---|
| Step-by-step guide | [docs/QUICKSTART.md](./docs/QUICKSTART.md) |
| Lower-level entry points (`/advanced`, `/v1`, `/beta`) | [docs/ADVANCED.md](./docs/ADVANCED.md) |
| Program id (mainnet) | `hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR` |
| Docs | https://mimirfeeds.io/docs/ |
| Mimir API | https://api.mimirfeeds.io |
| App | https://app.mimirfeeds.io |
| Cookbook (consumer programs) | https://github.com/QuantuLabs/mimir-cookbook |
| License | Apache-2.0 |
