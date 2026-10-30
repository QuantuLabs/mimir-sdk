# Mimir SDK

TypeScript SDK for [Mimir](https://mimirfeeds.io/docs/), a Solana oracle that calculates token and index prices onchain from liquidity-pool accounts. Each feed stores its latest price in a feed account. A refresh instruction, which anyone can send, recalculates it from the pools. A program that needs a current price puts that refresh in its own transaction, just before the instruction that reads it.

Glossary:
- classic feed = Source Feed = `kind: "token"`: a price from liquidity pools.
- composite = index = Composite Feed = `kind: "index"`: a weighted basket of classic feeds.
- `feed` = the feed account address (base58); `feedId` = the feed's 32-byte id (encoded as an address).

Status: beta. The root exports one client, `Mimir`, and `MimirError`. Everything else lives under `@quantulabs/mimir-sdk/advanced` and may change ([docs/ADVANCED.md](./docs/ADVANCED.md)). Field-by-field guide: [docs/QUICKSTART.md](./docs/QUICKSTART.md).

## Install

```bash
npm install @quantulabs/mimir-sdk
```

Node.js 20.18 or later, or any browser bundler: the root entry uses no Node built-in. Every snippet is ESM (`.mjs`, or `"type": "module"`).

## Quickstart

**1. First price**

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir();
const sol = await mimir.price("SOL");
console.log(sol.price, sol.slot, sol.confidenceBps); // e.g. 182.41 462544186n 12
```

**2. Live**

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir();
const stop = mimir.watch(["SOL", "TSLAX"], (p) => console.log(p.ticker, p.price, p.quote?.symbol));
setTimeout(stop, 60_000);
```

**3. Create a feed** (Node; in a browser pass the connected wallet: `new Mimir({ wallet })`)

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
import { readFileSync } from "node:fs";
const mimir = new Mimir({ wallet: JSON.parse(readFileSync("wallet.json", "utf8")), rpc: process.env.RPC });
const feed = await mimir.createFeed({ mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm" }); // WIF; 2 approvals
console.log(feed.ticker, feed.price.price, feed.price.address);
```

**4. Create an index**

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
import { readFileSync } from "node:fs";
const mimir = new Mimir({ wallet: JSON.parse(readFileSync("wallet.json", "utf8")), rpc: process.env.RPC });
const index = await mimir.createIndex({ ticker: "CHIPS", components: { MRVL: 1, INTC: 1, SKHY: 1 } });
console.log(index.ticker, index.price.price);
```

**5. On-chain** (refresh, then your instruction, in one transaction)

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
import { Transaction } from "@solana/web3.js";
const mimir = new Mimir({ wallet, rpc: process.env.RPC });
const tx = new Transaction().add(...await mimir.withFreshPrice("SOL", [yourInstruction]));
// your program reads the SOL feed account after the refresh: see "Read the price onchain"
```

Variants, one line each:
- **Dry run:** `await mimir.createFeed({ mint, dryRun: true })` returns the steps, the approvals and the full SOL cost; it needs no wallet and signs nothing. Creating a feed needs an `rpc` (`new Mimir({ rpc })`): pool discovery through the Mimir API is not available.
- **RPC mode:** `new Mimir({ rpc })` reads and finds pools on your RPC only, with zero Mimir API calls.
- **Server + browser:** the server calls `createFeed({ mint, skipSend: true, payer })` and returns the next unsigned step; the browser signs it with `mimir.sign(step)` and posts it back with `resume` and `signed` (below).

## Two modes, one switch: `rpc`

| | No `rpc` (default) | `new Mimir({ rpc })` |
|---|---|---|
| `price`, `prices`, `watch` | the free, keyless Mimir API (`https://api.mimirfeeds.io`) | on chain from your RPC (stored, or simulated live when not fresh) |
| Pools for `createFeed` | the Mimir API's pool candidates | a bounded scan of the venue programs on your RPC (15 `getProgramAccounts` per quote, then 1–3 reserve reads) |
| Transactions (`createFeed`, `createIndex`, `withFreshPrice`) | Solana's public RPC, which refuses browsers and rate-limits: pass your own `rpc` to send transactions | your RPC |

- A price is `{ ticker, kind, address, token, quote, sources | components, score, price, confidenceBps, dispersionBps, slot, updatedAt, reason? }`. `price` is in **USDC**, also for a SOL-quoted feed (`quote` names the pools' quote). It is `null` when the feed cannot be priced, and `reason` says why. `slot` is the Solana slot whose pool states produced the price: anyone can replay it. An index lists its `components` and their weights; a token feed, its `token`, its `sources` (pools, each with `liquidityUsdc`) and its `score` (`{ value, band }` out of 100). Wire fields the API cannot fill are `null` (for example `token.symbol`, a component `weight` without a price).
- RPC mode reads the feed account: priced while its publication is fresh or needs a refresh, a SOL-quoted feed through Mimir's own SOL/USDC feed. It omits `token`, `sources`, `components` and `score`. Exact onchain fields (`priceX64`, status): `getPrice` under `/advanced`.
- Every pool is checked on chain before use, whichever mode found it. The Mimir program checks everything again on chain.
- No silent fallback: an unreachable API is an error with the hint « pass your own rpc », never a switch to another endpoint.
- `watch` polls one batch request per tick, every 5 s by default (minimum 2 s). A `MimirError` with `retry: "never"` stops it.

## Create a feed

`createFeed({ mint })` resolves the token's symbol (verified list, else its on-chain metadata), refuses a token that already has a feed (`FEED_EXISTS`, unless `variant: "new"`), finds the candidate pools, checks them on chain, picks the same set the Mimir App would (USDC pools unless the SOL pools score at least 5 higher), takes the first free ticker from the symbol (`WIF`, `WIF1` … `WIF19`), buys the COLA for the ticker tariff, creates the feed with its first price and waits for `finalized`. It returns `{ state: "ready", ticker, feed, price, signatures, cost }`.

Options: `ticker` (override), `quote` (`"USDC"` or `"SOL"` forces the pool quote), `pools`, `recipe`, `require: "market-grade" | { minScore }`, `variant: "new"`, `onStep` (awaited progress events: `prepared` means « approve `index` of `of` in your wallet »), `dryRun`.

Wallets: a 64-byte secret key (a Solana CLI key file as JSON, a `Uint8Array` or base58), a web3.js `Keypair`, a WebCrypto Ed25519 `CryptoKeyPair`, a `@solana/kit` signer, a Wallet Standard wallet, a wallet-adapter (`useWallet().wallet`), or `{ address, sign(step) }`. Mimir create transactions are Transaction v1: a wallet that cannot sign them is refused with `WALLET_UNSUPPORTED`. A secret key stays inside the instance: `JSON.stringify(mimir)` is `{ mode, cluster, address }`.

A classic SOL-paid feed takes 2 approvals: `buy-cola`, then `create+price`.

### Resume after an interruption

If a creation stops after the COLA purchase (the wallet declines the second approval, the network drops), the error carries `signatures`. Pass them back as `after`: the COLA already bought is reused, and only the remaining steps are signed.

```ts
import { Mimir, MimirError } from "@quantulabs/mimir-sdk";
declare const wallet: unknown;
const mimir = new Mimir({ wallet, rpc: process.env.RPC }), mint = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
try {
  await mimir.createFeed({ mint });
} catch (e) {
  if (e instanceof MimirError && e.signatures?.length) await mimir.createFeed({ mint, after: e.signatures });
}
```

Save `signatures` if you want to resume later. A new creation always buys its own COLA. With the server split, the error's `signatures` (JSON-safe) go back as `resume.after`:

```ts
import { MimirError, type ServerStep } from "@quantulabs/mimir-sdk";
declare const post: (body: object) => Promise<ServerStep>;
declare const r: ServerStep, e: unknown, mint: string, payer: string;
if (e instanceof MimirError && e.signatures) await post({ mint, skipSend: true, payer, resume: { ...r, after: e.signatures } });
```

### Server + browser

```ts
import { Mimir, type ServerStep } from "@quantulabs/mimir-sdk";
declare const post: (body: object) => Promise<ServerStep>;
declare const wallet: unknown;
const server = new Mimir({ rpc: process.env.RPC }); // no wallet, no secret
export const handle = (body: Parameters<typeof server.createFeed>[0] & { skipSend: true; payer: string }) => server.createFeed(body);
const mimir = new Mimir({ wallet }), mint = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
let r = await post({ mint, skipSend: true, payer: mimir.address });
while (r.state === "sign") r = await post({ mint, skipSend: true, payer: mimir.address, resume: r, signed: await mimir.sign(r.step) });
```

Each step is JSON-safe data (no secret, no RPC URL). The server re-admits the signed wire against the step (any change beyond the network fee is `REVIEW_CHANGED` and nothing is sent), proves every earlier receipt on chain, sends, waits for `finalized`, then returns the next step or `ready`.

The server only relays steps that call the creation programs (Mimir, compute budget, system, SPL Token, Token-2022, associated token, Jupiter, Memo), decides `ready` from the feed on chain, and re-plans before sending a `buy-cola`. One call can wait up to 120 s for `finalized`: give the endpoint a timeout above that and cap its concurrency per payer.

### What it costs

- Creation is paid in SOL: the SDK buys the ticker's COLA with SOL in its own transaction (`buy-cola`) and the program burns it. Every wallet buys the full ticker COLA, even one that already holds COLA.
- The ticker fee is the protocol's base amount times a multiplier set by the ticker's length (a 1-character ticker needs an allowance only). The composite activation and price fees work the same way.
- The protocol admin sets all of them on chain (AdminConfig), and the SDK reads them at each creation: if they change, the next plan follows.
- `createFeed({ mint, dryRun: true })` returns the exact live amounts: `tariffCola` and `totalLamports` (`totalLamports` excludes the tariff; the buy-cola review shows its SOL amount). `createIndex({ ..., dryRun: true })` adds `activationFeeLamports`.
- Account rent for the feed and its ticker claim stays locked: V1 feeds cannot be closed. Each transaction pays its network fee. The classic first price and later refreshes carry no Mimir fee.

Metadata (display name, image, categories) is managed in the Mimir App: https://app.mimirfeeds.io

## Errors

Every error is a `MimirError` with `code`, `message`, one `hint` and `retry` (`"now"`, `"later"`, `"never"` or `"after-refresh"`).

| Code | When |
|---|---|
| `NO_WALLET` | a write without a wallet, or a browser wallet not connected |
| `WALLET_UNSUPPORTED` | an unknown wallet shape, or no Transaction v1 signing |
| `WALLET_REJECTED` | the wallet declined; nothing was sent for this step |
| `REVIEW_CHANGED` | the wallet edited the transaction; nothing was sent |
| `EXPIRED` | the approval was too slow; call again with `after: error.signatures` |
| `NOT_FOUND` | an unknown feed or ticker, or a mint that is not a token |
| `FEED_EXISTS` | the token already has a feed (`error.feeds`) |
| `NO_POOL` | no eligible pool, or no set meets `require` |
| `UNPRICEABLE` | the pools cannot make a price right now |
| `TICKER_TAKEN` | the ticker, or all 20 automatic candidates, are claimed |
| `INSUFFICIENT_SOL` | the payer cannot fund this step and the next |
| `PENDING` | a step was sent and its outcome is unknown; call `createFeed` again with `after: error.signatures`: the COLA already bought is reused |
| `RATE_LIMITED`, `CAPACITY`, `UPSTREAM_UNAVAILABLE`, `RPC` | the API or the RPC is unavailable; the message carries `Retry-After` |

`MimirError.from(error)` classifies a failed send or simulation, including Mimir program errors.

## Read the price onchain

What a consumer program checks, in this order (the cookbook's Pinocchio program, [`programs/mimir-cookbook/src/lib.rs`](https://github.com/QuantuLabs/mimir-cookbook/blob/main/programs/mimir-cookbook/src/lib.rs), does exactly this for a classic feed; start from it):

1. **Owner and identity.** The feed account is owned by the Mimir program id (`hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR`) and is not a signer. A classic feed starts with `MIMIRSNP` and its address is the PDA `["feed_snapshot", feed_id]` of the Mimir program (`feed_id` = the 32 bytes at offset 16).
2. **Pin.** Store `(feed, generation)` when you first bind a feed (`getPrice(...).feed`, `.generation` from `/advanced`) and refuse any other feed.
3. **Refresh in this transaction.** Load the Instructions sysvar. With k feeds, the k instructions just before yours (relative positions −k..−1, in the order given to `withFreshPrice`) are Mimir refreshes: for a classic feed, program id = Mimir, first data byte = `89`, and account 0 = the feed. A composite refresh is `87` with the composite at account 1 (account 0 = the payer), and its layout differs; the cookbook has no composite consumer yet, so the steps here are for classic feeds.
4. **Fresh now.** Read `Clock::get()?.slot` and accept the price only if all hold: the snapshot revision is non-zero, the status byte is `0` (not degraded) and the quote status is `0`, the routeability byte is below `4`, `valid_from_slot ≤ slot ≤ valid_until_slot`, and the lower bound is non-zero. Otherwise refuse (the cookbook returns `NOT_FRESH`).
5. **Use the bound that protects you.** The cookbook lender values collateral at the lower bound (Q64.64).

Classic snapshot offsets, as the cookbook reads them ([`programs/mimir-cookbook/src/lib.rs#L61-L80`](https://github.com/QuantuLabs/mimir-cookbook/blob/main/programs/mimir-cookbook/src/lib.rs#L61-L80)); integers are little-endian:

| field | offset | size | type |
|---|---|---|---|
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

The cookbook reads neither the generation nor the mid price; the SDK's `src/v1/layout/classic.ts` owns the full layout. A composite account's layout differs and is not documented yet.

Until the Rust crate ships, take the offsets from the cookbook program's `feed` module rather than writing your own. A Rust consumer crate is coming. An Anchor program applies the same checks; the cookbook's Pinocchio program is the reference today.

## Advanced

`@quantulabs/mimir-sdk/advanced` keeps every 0.7 name: `getPrice`, `getPrices`, `watchPrices`, `withFreshPrice`, `refreshInstructions`, `simulatePrice`, `listFeeds`, `getFeedInfo`, `scoreFeed`, `recommendPools`, `planFeed`, `createFeed(plan, { sign })`, `planComposite`, `createComposite`, `keyPairSigner`, `jupiterSwapBuild`, and the client's parts: `recommend`, `poolCandidates`, `resolveToken`, `searchTokens`, `autoTicker`. `@quantulabs/mimir-sdk/create` still re-exports the create names for 0.7 code.

## Migrating from 0.6

The root exports only `Mimir` and `MimirError` since 0.7. The 0.6 functions are unchanged under `/advanced`:

```ts
import { getPrice } from "@quantulabs/mimir-sdk/advanced";
```

## Program ids

| Cluster | Program id |
|---|---|
| mainnet | `hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR` |

## Links

- Docs: https://mimirfeeds.io/docs/
- App: https://app.mimirfeeds.io
- Cookbook: https://github.com/QuantuLabs/mimir-cookbook

## License

Apache-2.0
