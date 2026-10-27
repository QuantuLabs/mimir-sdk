# Mimir SDK

TypeScript SDK for [Mimir](https://mimirfeeds.io/docs/), a Solana oracle that calculates token and index prices onchain from liquidity-pool accounts. Each feed stores its latest price in a feed account. A refresh instruction, which anyone can send, recalculates it from the pools. A program that needs a current price puts that refresh in its own transaction, just before the instruction that reads it.

Glossary:
- classic feed = Source Feed = `kind: "token"`: a price from liquidity pools.
- composite = index = Composite Feed = `kind: "index"`: a weighted basket of classic feeds.
- `feed` = the feed account address (base58); `feedId` = the feed's 32-byte id (encoded as an address).

Status: beta. The subpaths `./advanced`, `./beta` and `./v1` are advanced and may change ([docs/ADVANCED.md](./docs/ADVANCED.md)).

## Install

```bash
npm install @quantulabs/mimir-sdk
```

Node.js 20.18 or later, or any browser bundler: the root entry uses no Node built-in. Types: the SDK's own declarations need no `@types/node`, but those of `@solana/kit` and `@solana/web3.js` (its dependencies) do with `skipLibCheck: false`, so `@types/node` is an optional peer: `npm i -D @types/node` if `tsc` reports a missing `node:url` or `Buffer`.

## First price

```ts
import { getPrice } from "@quantulabs/mimir-sdk";
const price = await getPrice("SOL");
console.log(price.ticker, price.price, price.quote, price.status, `live=${price.live}`);
```

Save it as `first-price.mjs` and run `node first-price.mjs`:

```
SOL 101.08 USDC fresh live=true
```

On the default RPC, a feed can come back as its stored price: `live: false`, with `ageSlots` saying how old it is (we saw ≈ 4 days). Show `ageSlots` next to the price, or don't display a `live: false` price as live.

`getPrice("COLA")` works the same way (COLA is SOL-quoted, so its price is a small number of SOL).

`getPrice` takes a ticker or a feed address. Find feeds at https://app.mimirfeeds.io, or pass feed addresses. Tickers that resolve today include `SOL`, `COLA`, `WETH`, `NVDAX` (tokens) and `BTCVSETH` (index). It reads mainnet through Solana's public RPC by default; pass `{ rpc }` to use your own. `getPrices([...])` reads several feeds at once; `watchPrices(feeds, onPrice, { rpc })` polls them (default every 5 s; about 10 RPC calls per non-fresh feed per poll, so use `live: false` or your own RPC for many feeds) and returns the unsubscribe function; `listFeeds({ rpc })` lists every feed (`{ feed, ticker, kind }`) and uses `getProgramAccounts`, which some RPCs refuse. The public RPC is rate-limited: the SDK waits and retries an HTTP 429 twice, but after a few calls in a row even a single feed can come back as its stored price (`live: false`). In production, pass your own RPC. In a browser you must: the public RPC refuses requests from web pages (HTTP 403). In a public web app the RPC URL ships to every visitor, so use a provider key restricted to your domain, or proxy reads through your own server.

By default the read is live: when the stored price is not `fresh`, the SDK simulates the feed's refresh (never sent) and returns what it would record now, with `live: true`. If the simulation fails, you get the stored price with `live: false` and `liveError` set (`watchPrices` also calls `onError` once per failure burst). On the public RPC, prices are often stored (`live: false`): check `ageSlots`. `{ live: false }` reads the stored account only. `live: true` is what a refresh would record, not onchain state: onchain, put the refresh in your transaction.

| `status` | Meaning | What to do |
|---|---|---|
| `"fresh"` | Valid at the slot of the read | Use it |
| `"needs-refresh"` | The last price, past its validity window | Display it; to act on it, refresh in your transaction (`withFreshPrice`) |
| `"degraded"` | The last good price, carried forward by a refresh that could not calculate a new one | Display it; do not act on it |
| `"none"` | No price | Nothing to show |

`mode: "current-point"`: one pool's price at this slot, no history; cap what you risk on it. Otherwise `mode` is `"standard"`.

`price` is a JavaScript number for display; `priceX64` is the exact value. `mantissa` × 10^`exponent` is the program's fixed-exponent form, coarse for small prices. More in [docs/QUICKSTART.md](./docs/QUICKSTART.md).

## In a browser

Solana's public RPC refuses web pages (HTTP 403), so pass your own:

```ts
import { watchPrices } from "@quantulabs/mimir-sdk";
const stop = watchPrices(["SOL"], render, {
  rpc: import.meta.env.VITE_RPC_URL,
  onError: (error) => console.warn(error.code, error.hint), // a "never" error (the 403) stops the polling
});
```

The RPC URL ships in your bundle: use a provider key restricted to your domain, or a proxy.

## Use a fresh price in your program

Put the Mimir refresh right before your instruction, in the same transaction. Your program reads the feed account after the refresh has written it.

```ts
import { withFreshPrice } from "@quantulabs/mimir-sdk";

const { instructions } = await withFreshPrice({
  feeds: ["COLA"],
  instructions: [yourInstruction],
  payer: walletAddress, // base58
});
```

`instructions` is, in order: one compute-budget instruction sized for the refreshes plus yours, the refreshes, then your instructions. Nothing is inserted between the last refresh and your first instruction, so your program can check the refresh at a fixed position through the Instructions sysvar. `refreshInstructions(feeds, { payer })` returns the refreshes alone; `simulatePrice(feeds)` shows what a refresh would record now, without sending anything.

Instructions use the SDK shape `{ programAddress, accounts: [{ address, isSigner, isWritable }], data }`; `toWeb3Instruction` converts one for `@solana/web3.js`, and `withFreshPrice` also takes web3.js `TransactionInstruction`s and returns the same type. `simulate: true` sets the compute limit to the simulated units plus the planned refresh units. Pin `(price.feed, price.generation)` in your program. Refreshing a Source Feed carries no Mimir fee; a Composite Feed refresh that records a new price pays a refresh fee in SOL ([Fees](https://mimirfeeds.io/docs/guides/fees.html)).

A program reading the feed account must check that its owner is the Mimir program id below. The [cookbook](https://github.com/QuantuLabs/mimir-cookbook) has consumer programs to start from.

## Read the price onchain

What a consumer program checks, in this order (the cookbook's Pinocchio program, [`programs/mimir-cookbook/src/lib.rs`](https://github.com/QuantuLabs/mimir-cookbook/blob/main/programs/mimir-cookbook/src/lib.rs), does exactly this for a classic feed; start from it):

1. **Owner and identity.** The feed account is owned by the Mimir program id (`hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR`) and is not a signer. A classic feed starts with `MIMIRSNP` and its address is the PDA `["feed_snapshot", feed_id]` of the Mimir program (`feed_id` = the 32 bytes at offset 16).
2. **Pin.** Store `(feed, generation)` when you first bind a feed (`price.feed`, `price.generation` from the SDK) and refuse any other feed.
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

## Check a feed

```ts
import { getFeedInfo, scoreFeed } from "@quantulabs/mimir-sdk";

const info = await getFeedInfo("SOL");
const s = scoreFeed({ pools: info.pools, capBps: info.maxDispersionBps }); // { score, band, costToMove, pauseCost, factors, marketFit } or null
```

`info.pools` lists each source pool with its venue, exchange, depth to move it 50 bps in USDC (live: a ring older than 150 slots is replaced by a simulated refresh; a SOL-quoted feed converts with Mimir's live SOL price), fee, confidence and recipe mode. The score is information only: depth 50%, then staying priced, exchanges and activity; it is `null` when a depth is unknown. `s.marketFit` (`{ fit, eligible, confFloorBps, reason }`) says whether the feed fits a market (e.g. a lending/perps market) as created (2+ pools or a native-bounded/interval/sampled/point recipe, and conf ≤ `marketMaxConfBps`, default 100); `fit: false` scales the score by 0.6. `recommendPools(candidates)` picks the best set of pools to create a feed from; give routeable DLMM candidates `dlmmRouteableDepth` and the mode the SDK will seal.

## Create a feed (on-chain)

```ts
import { generateKeyPairSigner } from "@solana/kit";
import { planFeed, createFeed, keyPairSigner } from "@quantulabs/mimir-sdk/create";

const rpc = "https://your-rpc.example"; // your own mainnet RPC
const { address: payer, keyPair } = await generateKeyPairSigner(); // a script; fund this address with SOL first
const plan = await planFeed({ payer, ticker: "MYTOK", baseMint: MINT, quote: "USDC", rpc });
console.log(plan.steps.map((s) => s.kind), plan.totalLamports, plan.tariffCola, plan.warnings); // ["buy-cola", "create+price"]; totalLamports excludes the COLA tariff
const receipt = await createFeed(plan, { sign: await keyPairSigner(keyPair), rpc }); // or (s) => wallet.signTransaction(s.transaction.serializedTransaction)
console.log(receipt.state, receipt.feed, receipt.price?.price); // "ready" | "failed" | "pending"
```

In an app, the user's wallet signs: pass `payer` = the wallet address and `sign: (step) => wallet.signTransaction(step.transaction.serializedTransaction)`; `sign(step)` is called once per transaction with its review.

A classic feed on chosen pools: `planFeed({ payer, ticker: "MYTOK", baseMint: MINT, quote: "USDC", pools: [POOL], recipe: "native-bounded", rpc })`.

Naming: `plan*` returns a plan (`planFeed`, `planComposite`); `prepare*Step` builds one step to sign (`prepareFeedStep`, `prepareCompositeStep`); `create*` runs the plan. Deprecated aliases: `prepareFeed` → `planFeed`, `prepareComposite` → `prepareCompositeStep`, `prepareStep` → `prepareFeedStep`.

`planFeed` builds and signs nothing: it returns the steps, the estimated SOL, the prompts, each pool's recipes with their trade-off, and warnings. `createFeed` builds each step just in time, hands its exact review (simulated debit, network fee, writes, compute, bytes) to `sign`, sends the same bytes every second until processed, and waits for `finalized` before the next step. Two wallet approvals by default: the SOL→COLA purchase in its own transaction, then CREATE with the first price in the same transaction (a pair too large for one transaction falls back to CREATE, then the first price). A wallet that changes anything but the network fee is refused with `REVIEW_CHANGED`; nothing is sent.

- Recipes: `default` (spot; never pauses), `native-bounded` (Raydium CLMM/CPMM, Meteora DLMM; market-eligible, may pause on a sharp jump), `current-point` (Meteora DLMM). Interval recipes throw `NOT_SUPPORTED` for now.
- Pools: pass `pools`, or the deepest eligible DexScreener pool is used (addresses only, never prices).
- The COLA purchase defaults to Jupiter's keyless `GET /swap/v2/build` (public, rate-limited); pass `jupiterSwapBuild({ apiKey })` with a free key or your own `buildSwap`. Every build is validated and simulated before you sign.
- Pass your own `rpc` (required by `createFeed`; it is kept out of the plan): a load-balanced RPC is read monotonically (`minContextSlot`). After a send, the wait polls once per second and rides out 429 and transport errors (Retry-After honoured). If the outcome stays unknown, the receipt is `pending`: check later and call `planFeed` again to resume. Errors: `TICKER_TAKEN`, `UNPRICEABLE`, `INSUFFICIENT_SOL`, `SWAP_UNAVAILABLE`, `REVIEW_CHANGED`, `NOT_SUPPORTED`.

### What it costs

- Ticker tariff, paid in COLA and burned (`plan.tariffColaRaw`, `plan.tariffCola`). `plan.totalLamports` excludes it: the flow buys the COLA with SOL in the buy-cola step, whose review shows the SOL amount.
- Account rent for the feed and its ticker claim. It stays locked: V1 feeds cannot be closed.
- Network fees for each transaction.
- The classic first price and later refreshes carry no Mimir fee.
- Composite (index) feeds: activation 0.001 SOL + 0.0007 SOL per component to the treasury, plus 0.0008 SOL per foreign component to its owner. Each new composite price costs 20,000 lamports: 80 % to the owner, 20 % to the treasury.

Ticker tariff:

| letters | standard COLA |
|---|---|
| 2 | 200,000 |
| 3 | 40,000 |
| 4 | 10,000 |
| 5+ | 4,000 |

Set by governance; the plan returns the live value (`plan.tariffCola`).

Metadata (display name, image, categories) is managed in the Mimir App: https://app.mimirfeeds.io

### Composite (index) feeds

An index over 2 to 5 existing classic feeds, by ticker or feed id, each with a quantity (up to 9 decimals):

```ts
import { planComposite, createComposite, keyPairSigner } from "@quantulabs/mimir-sdk/create";

const plan = await planComposite({ payer, ticker: "MYIDX", quote: "USDC", rpc,
  components: [{ feed: "SOL", quantity: "1" }, { feed: "WETH", quantity: "0.05" }] });
// plan.steps: buy-cola, then create+price (CREATE_COMPOSITE with its first price); plan.activationFeeLamports
const receipt = await createComposite(plan, { sign: await keyPairSigner(keyPair), rpc });
```

Costs: the ticker tariff in COLA, the activation fee (0.001 SOL + 0.0007 SOL per component to the treasury, plus 0.0008 SOL per foreign component to its owner), locked rent and network fees; `plan.totalLamports` sums all but the ticker tariff, which the buy-cola step buys with SOL (its review shows the SOL amount). Invalid components are refused before any purchase. A `pending` receipt means the CREATE was sent with an unknown outcome: never re-sign; `planComposite` later returns `TICKER_TAKEN` once it landed.

### Known limits

- With a COLA purchase, the Fresh first-price check can only run after the purchase (CREATE cannot be simulated without COLA), so a pool that cannot be priced is refused after the COLA is bought. The COLA stays in your wallet.
- If pools move between the check and the send, CREATE can land with a degraded first price; the feed exists and the next refresh fixes it.
- Row vectors are read through a plain web3.js `Connection` without a context-slot fence; a wrong-cluster RPC fails at simulation, before anything is signed.

## Program ids

| Cluster | Program id |
|---|---|
| mainnet | `hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR` |

Exported as `MIMIR_PROGRAM_IDS`.

## Errors

The SDK throws `MimirError`:

```ts
import { MimirError } from "@quantulabs/mimir-sdk";

try {
  await sendTransaction(tx);
} catch (error) {
  const e = MimirError.from(error);
  console.log(e.code, e.name, e.retry, e.hint);
}
```

`hint` is specific where it can be: `TICKER_NOT_FOUND` points to `listFeeds` and the app, `INVALID_INPUT` names the field, `TICKER_TAKEN` asks for another ticker. In `/create`, RPC failures (HTTP 429 included, retried twice first) are `MimirError` `RPC` with `retry: "later"`, and an unfunded payer is `INSUFFICIENT_SOL`. `retry` says what to do next: `"now"` (rebuild from fresh reads and resend), `"after-refresh"` (add the refresh before your instruction), `"later"` (unavailable right now; retry in a few seconds) or `"never"`.

## Links

- Docs: https://mimirfeeds.io/docs/
- App: https://app.mimirfeeds.io
- Cookbook: https://github.com/QuantuLabs/mimir-cookbook

## License

Apache-2.0
