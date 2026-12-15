# Create feeds and indexes

The short version is in the [README](../README.md#create-a-feed). This page has the details: what happens, every option, wallets, resuming, and the server + browser split.

Creation needs `rpc`, `dryRun` included: `new Mimir({ wallet, rpc })`.

## What happens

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

- **Each step** is built just in time. The wallet sees its exact review: simulated debit, network fee, writes, compute, size.
- **The wallet must not change** anything but the network fee; otherwise `REVIEW_CHANGED`, and nothing is sent.
- **Pools:** with `pools`, those that can price (each must hold the mint); a pool that cannot is left out and named with its reason in `warnings` and `poolStatus`. Without, the SDK finds the token's pools on your RPC, checks them on chain, and picks the set the Mimir App would, possibly several pools.
- **Recipes** use native-bounded on Raydium CLMM and CPMM (CPMM oracle updated within 1,800 s). Ordinary Meteora DLMM uses Default spot, which stays priced when quiet but has lower coverage. A single spot pool is ineligible for market grade. You can request DLMM native explicitly. SOL converters keep their native recipe. Neither emits retired source flag 2. Orca, DAMM v2, PumpSwap and AMM v4 keep their defaults. Automatic native pricing can fall back to spot with a reduced-security warning. Explicit native requests never switch. With discovered or supplied pools, the final recipes and any fallback must meet `require`. If the SDK cannot verify the grade or score, it returns `NO_POOL` before purchase. Unsupported interval recipes throw `NOT_SUPPORTED`.
- **Token-2022 tokens** are read from Raydium CLMM, Meteora DLMM and PumpSwap pools, PumpSwap only when the Token-2022 token is the base; the other side is a classic SPL token. Other pools are left out with that reason.
- **The COLA purchase** uses Jupiter's keyless `GET /swap/v2/build` (public, rate-limited). Every build is checked and simulated before you sign.

## Costs

All fees are set on chain by the protocol admin and read at each creation, so these docs quote no amount: run `createFeed({ mint, dryRun: true })`. A shorter ticker costs more. The rent floor stays locked. The original creator can reclaim excess rent separately from refresh fees. A token-feed publish may charge the registry fee once when the revision advances, including a degraded publication. Dry runs include the maximum refresh charge in the balance needed for a first price or its retry. Samples have no refresh charge. The payer/System tail is required at a nonzero live fee and may remain on a prebuilt request after the fee falls to zero, where it debits nothing. See [Fees](https://mimirfeeds.io/docs/guides/fees.html).

| Dry-run field | Meaning |
|---|---|
| `ticker` | The ticker the creation would claim |
| `steps` | Each step's `kind` (`"buy-cola"`, `"create+price"`, `"create"`, `"first-price"`) and estimated cost |
| `tariffCola` | The ticker fee, in COLA. The `buy-cola` step buys it with SOL. |
| `maxRefreshFeeLamports` | Maximum Mimir refresh fee cap for the first price (from live `Registry` / `AdminConfig`; `0n` when zero) |
| `totalLamports` | Estimated SOL sum of `steps`: rent, missing COLA ATA rent, network fees, `maxRefreshFeeLamports`, and `activationFeeLamports` (for indexes). Excludes the Jupiter SOL input for `tariffCola` and any missing WSOL ATA rent (shown in the `buy-cola` review). |
| `warnings` | Anything worth reading before you create |
| `mix` | The pools' distinct `venues` and correlation `domains`, each pool's normalized weight (`weightsBps`), and the lowest share of the bounded, sampled and current-point pools (`qualifiedBps`; a mixed feed publishes only above 5,000) |
| `poolStatus` | Every pool listed or found: `eligible`, `refused` (with the reason), `unavailable` (paused, opening later, no liquidity now, or an RPC read that failed) or `not-shown` (beyond the 8 pools a search checks) |

## `createFeed` options

| Option | Meaning |
|---|---|
| `mint` | The token mint to price (required) |
| `ticker` | Your own ticker instead of the automatic one |
| `quote` | `"USDC"` or `"SOL"`: only use pools with that quote. With `pools`, the quote of those pools (default `"USDC"`). Without, USDC pools unless the SOL pools score at least 5 higher. |
| `pools` | Your own pool addresses; each must hold the mint (else `NOT_FOUND`). Pools whose CREATE does not fit one transaction are refused with `CREATION_TOO_LARGE`: `size` gives the measured bytes and accounts and the limits, `pools` the pool to remove first. A listed pool that cannot price is left out and named with its reason (« not used: … ») in `warnings`, on the created feed and on each server step too, and in `poolStatus` (`NO_POOL` when none can). Default: the SDK's pick, the best-scoring set whose CREATE fits. |
| `recipe` | Override the pricing recipe, one for all pools or one per listed pool, in the order of `pools`; a pool left out takes its entry with it |
| `weights` | With `pools`, one integer from 1 to 10,000 per listed pool, in the order of `pools`, its weight in the price; a pool left out takes its weight with it. A mix that never publishes is refused with `CLASSIC_BOUNDED_WEIGHT_INSUFFICIENT`, each pool's share in `rows`. Default: equal, or, when equal weights would not always publish a mix of spot and bounded, sampled or current-point pools, weights that give the latter more than half (named in `warnings`). The program keeps one pool per correlation domain: its first sampled or current-point pool when it has one. |
| `require` | `"market-grade"` or `{ minScore }`: refuse a weaker pool set (`NO_POOL`) |
| `variant` | `"new"`: create another feed even if the token has one |
| `onStep` | Awaited progress events. `prepared` means « approve step `index` of `of` in your wallet »; its `warnings` name the pools not used, a reduced security and a first price not checked before payment. |
| `after` | Resume an interrupted creation ([below](#resume-after-an-interruption)) |
| `dryRun` | Return the plan and cost; send nothing. Needs no wallet. |
| `skipSend`, `payer`, `resume`, `signed` | [Server + browser split](#server--browser-build-on-the-server-sign-in-the-browser) |

The result is `{ state: "ready", ticker, feed, price, signatures, cost }`: `price` as in [Read a price](../README.md#read-a-price), `signatures` each step's `{ kind, signature, slot }`, `cost` what the wallet spent, `{ sol, lamports }` (`"0"` in the server + browser split, which does not track it). `warnings`, when present, repeats the same three: pools not used, reduced security, a first price not checked before payment.

Display name, image and categories are managed in the [Mimir App](https://app.mimirfeeds.io).

## Index components

`createIndex` takes 1 to 5 components. Each one names an existing classic (token) feed, by ticker, feed address or mint, and must resolve to a live classic feed. A one-pool feed is embedded in the index; a component with several pools is read through its published price (its snapshot), and so is a one-pool Raydium CPMM native-bounded or DUAL feed beside it. A component read this way must be active, without sampled rows, and publish in the index quote (or SOL in a USDC index). Current-point and DUAL rows qualify, and so does a feed whose ownership was transferred. One-pool and several-pool components mix in any order.

| You give | The SDK uses |
|---|---|
| A ticker | That feed |
| A feed address | That feed |
| A mint | That mint's one-pool feed, USDC-quoted first, then SOL; otherwise its first feed with several pools |

A component read through its published price that does not qualify gives `COMPOSITE_CHILD_MULTI_ROW` with the reason, its address in `components`; no live classic feed gives `INVALID_INPUT`: [ERRORS.md](./ERRORS.md).

Every component must have a fresh price when the index is created; otherwise the creation stops with `UNPRICEABLE` before the index is written. The COLA already bought stays in the wallet: call again with `after: error.signatures` once each component prices.

`createIndex` takes existing feeds only. The `/beta` journey `prepareV1CompositeFeedJourney` also creates new components, each in its own step before the index, under the same rules. It checks the whole set, new components and the index, before the first paid step: a component the index cannot read, quotes that do not match, or a refresh that does not fit one transaction is refused before any component is created or COLA bought.

| `createIndex` option | Meaning |
|---|---|
| `ticker` | The index ticker (required), 1–12 of `A-Z0-9` |
| `components` | `{ [tickerFeedOrMint]: quantity }`: each component and its quantity in the basket |
| `quote` | `"USDC"` (default) or `"SOL"`. Each component must be quoted in the index's quote or in SOL; a USDC index converts SOL-quoted components. |
| `dryRun` | Return the plan and cost, with `activationFeeLamports`; send nothing |
| `onStep`, `after` | As in `createFeed` |

An index refresh that records a new price pays a refresh fee in SOL.

A transaction locks at most 64 accounts. When CREATE and the first price together need more, the index is created in two transactions, CREATE then its first price, with one more approval. `dryRun` shows it: `accounts` holds `createAndPrice`, `refresh`, `limit` and `mode` (`"single"` or `"split"`), and `steps` lists both transactions. In split mode each component is simulated fresh before the COLA purchase and again before CREATE; a component read through its published price whose confidence, interval width or dispersion is above the index limit is refused with `UNPRICEABLE`, naming the component (also in `components`), the metric and the limit. The index's own limits are at least each such component's sealed limits. A payer without SOL cannot simulate them: `unchecked` then holds the simulation error, and once the payer is funded a paid step of that plan answers `PLAN_STALE` until it is planned again. If the first price fails after CREATE landed, `UNPRICEABLE` says the index exists without a price yet, and `after: error.signatures` retries it: an index with several-pool components prices them again, then the index. An index whose refresh alone needs more than 64 accounts is refused with `TRANSACTION_TOO_LARGE` before anything is bought: `size` gives the measured accounts and the limits, `components` the component to remove first.

An index with a several-pool component is always created in split mode, and its first price is never merged with CREATE. When its components do not fit one transaction with the index, each group of components is refreshed in its own `child-price` step, then the `first-price` step publishes the index. A component with a current-point or DUAL row counts for the index only when its price was published in the same slot, so it is always refreshed in the index's own transaction, just before the index refresh, at the first price and at every later refresh. When those components and the index do not fit one transaction (64 accounts, 4,096 bytes), the index is refused with `TRANSACTION_TOO_LARGE` naming them (also in `components`), before anything is bought. Each step is one approval and appears in `steps` and `totalLamports`. A `child-price` step is awaited at `confirmed` and reports `confirmed` in `onStep`; every other step reports `finalized`. The index price must land within the index's component window after its components' prices (64 slots, about 25 seconds, for a new index of several-pool feeds): a slower approval is asked again from the components. `ready` is judged at the slot where the last step landed: the price was valid there, even when the read that follows finalization finds its window already passed.

An index price has two clocks: the slot its refresh wrote it, and the slot of its oldest component price, which the price's `slot` reports. Its `validUntilSlot` ends no later than its components' own validity, and a price written from a current-point component is not reused in a later slot.

## Which wallet can I pass?

Any signer that can sign Transaction v1: a 64-byte secret key (CLI key file as JSON, `Uint8Array` or base58), a web3.js `Keypair`, a WebCrypto Ed25519 `CryptoKeyPair`, a `@solana/kit` signer, a Wallet Standard wallet (wallet-adapter: `useWallet().wallet`). Others are refused with `WALLET_UNSUPPORTED`.

## Resume after an interruption

If a creation stops after the COLA purchase (declined approval, network drop), the error carries `signatures`. Pass them back as `after`: the COLA already bought is reused. A new creation without `after` always buys its own COLA.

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
