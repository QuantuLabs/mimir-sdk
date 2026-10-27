# Quickstart

## Install

```bash
npm install @quantulabs/mimir-sdk
```

Node.js 20.18 or later. The package works with `import` and `require`. The root entry uses no Node built-in, so it also bundles for a browser.

## Read a price

```ts
import { getPrice } from "@quantulabs/mimir-sdk";
const price = await getPrice("COLA");
console.log(price.ticker, price.price, price.quote, price.status, `live=${price.live}`);
// COLA 0.0000018058293218325213 SOL fresh live=true
```

- `getPrice(feedOrTicker, { rpc?, live?, payer? })` takes a ticker (`"COLA"`) or a feed account address. The ticker resolves through its onchain ticker account.
- Find feeds at https://app.mimirfeeds.io, or pass feed addresses. Tickers that resolve today: `SOL` (token), `NVDAX` (token), `BTCVSETH` (index).
- `getPrices(list, { rpc?, live?, payer? })` reads several feeds and returns the prices in the same order.
- Both read mainnet through `https://api.mainnet-beta.solana.com` by default. That endpoint is rate-limited: in production, pass `{ rpc: "<your RPC URL>" }`. The SDK waits and retries an HTTP 429 or 503 twice (`Retry-After`): retried twice, within 20 s in total. Past that, a read throws `MimirError` `RPC` with `retry: "later"`, and a refresh that cannot be prepared leaves the feed at its stored price (`live: false`): after a few calls in a row, this can happen even for a single feed.
- In a browser, pass your own `rpc`: the public RPC refuses requests from web pages (HTTP 403).
- No `getProgramAccounts`.

### `live`

- Default (`live: true`): feeds whose stored price is not `"fresh"` get their refresh simulated, with signature verification off and nothing sent. The result is what the refresh would record now, with `live: true`. `payer` is the simulation's fee payer for every feed (default: in `getPrices`, the creator of the first feed that needs a live simulation in that call; in `simulatePrice`, each feed's own creator).
- When a simulation cannot run, that feed keeps its stored price, with `live: false`. The live part never throws.
- `{ live: false }`: the stored account only.

### `status`

| `status` | Meaning | What to do |
|---|---|---|
| `"fresh"` | Valid at the slot of the read | Use it |
| `"needs-refresh"` | The last price, past `validUntilSlot` | Display it; to act on it onchain, refresh in the same transaction (`withFreshPrice`, below) |
| `"degraded"` | The last good price, carried forward by a refresh that could not calculate a new one | Display it; do not act on it |
| `"none"` | No price (`price` is `null`); `WALLST` reads `none` as of 0.6.0 | Nothing to show |

- `mode: "current-point"`: one pool's price at this slot, no history; cap what you risk on it. `"standard"`: the feed's recipe.
- `live: true` is what a refresh would record, not onchain state: onchain, put the refresh in your transaction.

## The `Price` object

| Field | Meaning |
|---|---|
| `feed` | Feed account address |
| `ticker` | Ticker, e.g. `COLA` |
| `kind` | `"token"` (Source Feed) or `"index"` (Composite Feed) |
| `quote` | `"USDC"`, `"SOL"`, or the quote mint address |
| `status` | `"fresh"`, `"needs-refresh"`, `"degraded"` or `"none"` (above) |
| `mode` | `"standard"` or `"current-point"` (above) |
| `live` | `true`: what a refresh would record now (simulated). `false`: stored account |
| `price` | `number` for display; `null` when `status` is `"none"` |
| `priceX64`, `lowerX64`, `upperX64` | Exact price and its bounds, Q64.64 (`bigint`) |
| `mantissa`, `exponent` | `mantissa × 10^exponent`: the program's fixed-exponent form, coarse for small prices; `priceX64` is the exact value |
| `confidenceBps`, `dispersionBps` | Confidence and dispersion between sources, in basis points |
| `slot`, `validUntilSlot`, `ageSlots`, `unixTs` | When the price was recorded, until when it is valid, its age at the read |
| `components` | Composite Feeds only: each component's feed, quantity, price and slot |

## Read with your own connection

`decodePrice` is the same authenticated decode `getPrice` uses. It checks the owner is the Mimir program, the account is not executable, the address is the feed's PDA, and classifies `status` at the slot you pass.

```ts
import { Connection, PublicKey } from "@solana/web3.js";
import { decodePrice } from "@quantulabs/mimir-sdk";

const connection = new Connection(RPC_URL, "confirmed");
const feed = new PublicKey(FEED_ADDRESS);
const { context, value } = await connection.getAccountInfoAndContext(feed);
if (!value) throw new Error("feed not found");
const p = await decodePrice(
  { address: feed.toBase58(), owner: value.owner.toBase58(), executable: value.executable, data: value.data },
  { slot: context.slot },
);
```

Pass `generation` in the second argument to pin a specific feed generation. `decodePrice` returns `live: false`.

## Use a fresh price onchain

The refresh is a Mimir instruction that recalculates the feed from its pools and records the result. Put it right before your instruction in the same transaction; your program then reads the feed account.

With `withFreshPrice` (SDK instruction shape `{ programAddress, accounts: [{ address, isSigner, isWritable }], data }`):

```ts
import { withFreshPrice } from "@quantulabs/mimir-sdk";

const { instructions, computeUnitLimit } = await withFreshPrice({
  feeds: ["COLA"],
  instructions: [yourInstruction],
  payer: walletAddress, // base58
  rpc: RPC_URL,
});
```

The result is one compute-budget instruction (the refreshes' units plus yours; your own `SetComputeUnitLimit`, if any, is merged), the refreshes in the order given, then your instructions. Nothing sits between the last refresh and your first instruction.

With `@solana/web3.js` instructions, use `refreshInstructions` and `toWeb3Instruction`:

```ts
import { ComputeBudgetProgram } from "@solana/web3.js";
import { refreshInstructions, toWeb3Instruction } from "@quantulabs/mimir-sdk";

const refresh = await refreshInstructions(["COLA"], { payer: wallet.publicKey.toBase58(), rpc: RPC_URL });
const instructions = [
  ComputeBudgetProgram.setComputeUnitLimit({ units: refresh.computeUnitLimit + 200_000 }),
  ...refresh.instructions.map(toWeb3Instruction),
  yourInstruction,
];
```

Refreshes of feeds with many pools can be too large for a legacy or v0 transaction; `compileMimirBetaTransactionV1` in `./beta` builds a Transaction v1 ([ADVANCED.md](./ADVANCED.md)).

Your program, on its side, should:

1. check the feed account's owner is the Mimir program id;
2. check through the Instructions sysvar that the Mimir refreshes sit just before it: with k feeds, at relative positions -k to -1, in the order given;
3. read the price and its status from the feed account, and apply its own limits.

The [cookbook](https://github.com/QuantuLabs/mimir-cookbook) has consumer programs that do this.

Fees: refreshing a Source Feed carries no Mimir fee; a Composite Feed refresh that records a new price pays a refresh fee in SOL. Details: [Fees](https://mimirfeeds.io/docs/guides/fees.html).

## Preview a refresh

```ts
import { simulatePrice } from "@quantulabs/mimir-sdk";
const [p] = await simulatePrice("COLA");
```

`simulatePrice` simulates the refresh with signature verification off and returns the `Price` it would record now (`live: true`). Nothing is signed or sent.

## Create a feed

```ts
import { prepareFeed, createFeed, keyPairSigner } from "@quantulabs/mimir-sdk/create";

const plan = await prepareFeed({ payer, ticker: "MYTOK", baseMint: MINT, quote: "USDC", rpc });
console.log(plan.steps.map((s) => s.kind), plan.totalLamports, plan.warnings); // ["buy-cola", "create+price"]
const receipt = await createFeed(plan, { sign: await keyPairSigner(keyPair) }); // or (s) => wallet.signTransaction(s.transaction.serializedTransaction)
console.log(receipt.state, receipt.feed, receipt.price?.price);
```

`prepareFeed` builds and signs nothing: it returns the steps, the estimated SOL, the prompts, each pool's recipes with their trade-off, and warnings. `createFeed` builds each step just in time, hands its exact review (simulated debit, network fee, writes, compute, bytes) to `sign`, sends the same bytes every second until processed, and waits for `finalized` before the next step. Two wallet approvals by default: the SOL→COLA purchase in its own transaction, then CREATE with the first price in the same transaction (a pair too large for one transaction falls back to CREATE, then the first price). A wallet that changes anything but the network fee is refused with `REVIEW_CHANGED`; nothing is sent.

- Recipes: `default` (spot; never pauses), `native-bounded` (Raydium CLMM/CPMM, Meteora DLMM; market-eligible, may pause on a sharp jump), `current-point` (Meteora DLMM). Interval recipes throw `NOT_SUPPORTED` for now.
- Pools: pass `pools`, or the deepest eligible DexScreener pool is used (addresses only, never prices).
- The COLA purchase defaults to Jupiter's keyless `GET /swap/v2/build` (public, rate-limited); pass `jupiterSwapBuild({ apiKey })` with a free key or your own `buildSwap`. Every build is validated and simulated before you sign.
- Pass your own `rpc`: a load-balanced RPC is read monotonically (`minContextSlot`). Errors: `TICKER_TAKEN`, `UNPRICEABLE`, `INSUFFICIENT_SOL`, `SWAP_UNAVAILABLE`, `REVIEW_CHANGED`, `NOT_SUPPORTED`.

## Errors

Every error the SDK throws is a `MimirError` with `code`, `name`, `retry` and `hint`. `MimirError.from(error)` classifies any error from a failed send or simulation.

| `retry` | What to do |
|---|---|
| `"now"` | Rebuild the transaction from fresh reads and resend |
| `"after-refresh"` | Put the Mimir refresh before your instruction in the same transaction |
| `"later"` | Unavailable right now; retry in a few seconds (an HTTP 429 gives the wait in `Retry-After`) |
| `"never"` | Retrying will not help; check the feed, the program id and the accounts |

SDK codes: `NOT_FOUND`, `TICKER_NOT_FOUND`, `TICKER_MISMATCH`, `NOT_A_FEED`, `WRONG_OWNER`, `EXECUTABLE`, `WRONG_ADDRESS`, `GENERATION_MISMATCH`, `CLOSED_PROGRAM`, `MALFORMED`, `INVALID_INPUT`, `RPC`, `EXPIRED` (blockhash expired), `PLAN_STALE` (a pool moved while the refresh was prepared), `UNKNOWN`; creation adds `TICKER_TAKEN`, `UNPRICEABLE`, `INSUFFICIENT_SOL`, `SWAP_UNAVAILABLE`, `REVIEW_CHANGED`, `NOT_SUPPORTED`. Program errors keep their numeric code and name. Without program logs, `MimirError.from(error, { instructions })` attributes a custom error to Mimir only when Mimir is the instruction at the failing index.

`refreshInstructions` and `withFreshPrice` throw `INVALID_INPUT` when the refreshes alone need more than 1,400,000 compute units; split the feeds over several transactions.

## Program ids

`MIMIR_PROGRAM_IDS.mainnet` = `hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR`.
