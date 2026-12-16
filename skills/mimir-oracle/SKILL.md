---
name: mimir-oracle
description: Integrate Mimir, a Solana oracle that computes token and index prices onchain from DEX pools (Raydium, Orca, Meteora, PumpSwap), with the TypeScript SDK @quantulabs/mimir-sdk. Use it to read or watch a Solana token price, to refresh and read a price inside your own transaction for a Solana program, or to create a price feed or an index for a token mint.
---

# Integrating Mimir with `@quantulabs/mimir-sdk`

For coding agents adding Mimir prices to an application or a Solana program.

## Facts

- Mainnet program id: `hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR`, the only mainnet program id.
- Package: `@quantulabs/mimir-sdk`, Node.js 20.18+ or a browser, ESM and CJS. The root exports the `Mimir` client, `MimirError`, and the session stores `memorySessionStore` and `browserSessionStore`. Lower layers are in `/advanced`, `/v1` and `/beta`, and can change between releases.
- `new Mimir()` reads from the free keyless Mimir API. `new Mimir({ rpc })` reads onchain from your RPC only. Transactions go to your `rpc`, else to Solana's public RPC, which is rate-limited and refuses browsers: pass your own `rpc` to send transactions.
- `mimir.price` returns USDC prices, a SOL-quoted feed included. `getPrice` (`/advanced`) returns the feed's own quote. Prices come from pool accounts only.

## The 5 snippets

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

**3. Create a feed** (Node; in a browser pass the connected wallet and your RPC: `new Mimir({ wallet, rpc })`)

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
import { readFileSync } from "node:fs";
const mimir = new Mimir({ wallet: JSON.parse(readFileSync("wallet.json", "utf8")), rpc: process.env.SOLANA_RPC_URL });
const feed = await mimir.createFeed({ mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm" }); // WIF
console.log(feed.ticker, feed.price.price, feed.price.quote);
```

**4. Create an index**

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
import { readFileSync } from "node:fs";
const mimir = new Mimir({ wallet: JSON.parse(readFileSync("wallet.json", "utf8")), rpc: process.env.SOLANA_RPC_URL });
const index = await mimir.createIndex({ ticker: "CHIPS", components: { MRVL: 1, INTC: 1, SKHY: 1 } });
console.log(index.ticker, index.price.price);
```

**5. Onchain** (the refresh, then your instruction, in one transaction)

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir({ wallet, rpc: process.env.SOLANA_RPC_URL });
const { signature } = await mimir.sendWithFreshPrice("SOL", [yourInstruction]);
// one Transaction V1: your program reads the SOL feed account right after the refresh
```

Variants:
- **Dry run:** `await mimir.createFeed({ mint, dryRun: true })` returns the steps to approve and the SOL they need (`totalLamports`, the SOL spent on COLA aside). It needs `rpc`, no wallet, and signs nothing.
- **RPC mode:** `new Mimir({ rpc })` reads and finds pools on your RPC only.
- **Server + browser:** the server calls `createFeed({ mint, skipSend: true, payer })` and returns the next unsigned step; the browser signs it with `mimir.sign(step)` and posts it back with `resume` and `signed`.

## Read a price (offchain)

- `mimir.price` returns `price` (USDC; `null` with a `reason` when not priced), `quote`, `slot`, `updatedAt`, `confidenceBps`. The fields below come from `getPrice` in `/advanced`.
- Check `p.status` before using `p.price`: `"fresh"` use it; `"needs-refresh"` display it, or refresh it in the same transaction (`withFreshPrice`); `"degraded"` display only; `"none"` no price.
- `p.live: true` is a simulated refresh, not onchain state.
- `p.mode === "current-point"`: one pool's price at this slot, with no history; cap what you risk on it.
- `p.price` is a `number` for display. For math, use `p.priceX64` (exact, Q64.64, in the feed's own quote).
- `mimir.watch(feeds, onPrice, onError)` polls one batch request every 5 s (minimum 2 s) and returns the unsubscribe function; an error with `retry: "never"` stops it.

## Use a price in a transaction (onchain)

- `sendWithFreshPrice(feeds, instructions)` builds one Transaction V1: compute budget, the refreshes, your instructions. It fits every feed, indexes included; an index whose component refreshes do not fit one transaction sends them first, every transaction approved up front.
- Wallet elsewhere: `buildWithFreshPrice(feeds, ixs, { payer })`, `mimir.sign(step)`, then send the wire. Your own transaction: `withFreshPrice(feeds, ixs)` returns the instructions in the type you gave: SDK, `@solana/kit` or `@solana/web3.js`; `simulate: true` sets the compute limit from a simulation.
- Keep the returned order, with your instruction right after the last refresh.
- Pin `(p.feed, p.generation)` from `getPrice` (`/advanced`) in your program.
- In the consumer program: check that the feed account's owner is the Mimir program id; check through the Instructions sysvar that the Mimir refreshes sit just before your instruction (with k feeds, at relative positions −k to −1, in the order given); then read the feed account.
- A price is fresh onchain when: snapshot revision non-zero, status byte 0, quote status 0, routeability below 4, `valid_from_slot <= Clock.slot <= valid_until_slot`, lower bound non-zero. A token-feed refresh has program id Mimir, `data[0] = 89` and the feed as account 0. An index refresh has `data[0] = 87`, the payer as account 0 and the index as account 1.
- Examples, with the `feed` offsets and the `fresh_at` rule: https://github.com/QuantuLabs/mimir-cookbook.

## Create a feed (from code)

- `mimir.createFeed({ mint })` takes the token's mint address: symbols are not unique. The ticker is the token's verified symbol, the first free of `SYMBOL`, `SYMBOL1` … `SYMBOL19`; `ticker` overrides it.
- Run `createFeed({ mint, dryRun: true })` first, and show `plan.steps`, `plan.totalLamports`, `plan.tariffCola` and `plan.warnings` before asking for any approval.
- `plan.steps` lists the approvals: usually `buy-cola` then `create+price`; `create` then `first-price` when they do not fit one transaction; `first-price` alone when resuming a feed created without a price.
- A token that already has a feed gives `FEED_EXISTS` with `error.feeds`; `variant: "new"` creates another one on purpose.
- After `WALLET_REJECTED` or `PENDING`, call `createFeed` again with `after: error.signatures`: it reuses the COLA already bought.
- Costs, all set onchain and returned live by `dryRun`: the ticker fee in COLA (by ticker length), bought with SOL and burned; the feed's rent, which stays in the account (its creator can reclaim the rent above the minimum); network fees; the refresh fee of the first price; for an index, the activation fee.
- Index: `mimir.createIndex({ ticker, components: { MRVL: 1, INTC: 1 } })` combines 1 to 5 existing feeds; `dryRun` adds `activationFeeLamports`.
- Display name, image and categories are managed in the Mimir App: https://app.mimirfeeds.io

## Errors

Catch errors and call `MimirError.from(error)`. Act on `retry`:

- `"now"`: rebuild from fresh reads and resend.
- `"after-refresh"`: put the refresh before your instruction.
- `"later"`: retry in a few seconds.
- `"never"`: stop and show `hint`.

## Rules

- Resolve tickers with `mimir.price`.
- Treat only `status: "fresh"` as fresh.
- Decode accounts with `decodePrice` (`/advanced`) offchain; onchain, use the cookbook's `feed` offsets and `fresh_at` rule.

Docs: https://mimirfeeds.io/docs/ · API: https://api.mimirfeeds.io · SDK: https://github.com/QuantuLabs/mimir-sdk
