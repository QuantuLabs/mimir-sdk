# Quickstart

From a first price to a price used onchain, one step at a time.

| You need | For |
|---|---|
| Node.js 20.18 or later | every step |
| A Solana RPC URL in `SOLANA_RPC_URL` | steps 5 and 6, and step 2 through your RPC |
| A funded wallet | step 6 |

In the examples, `RPC_URL` stands for your RPC URL, `FEED_ADDRESS` for a feed account address, `MINT` for a token mint, and `wallet` / `walletAddress` for your wallet and its base58 address. Steps 2 and 6 use the `Mimir` client; steps 3 to 5 use `@quantulabs/mimir-sdk/advanced`, which returns the exact onchain fields ([ADVANCED.md](./ADVANCED.md)).

## 1. Install

```bash
npm install @quantulabs/mimir-sdk
```

## 2. Read a price

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir({ rpc: process.env.SOLANA_RPC_URL }); // or new Mimir() for the free Mimir API
const price = await mimir.price("COLA");
console.log(price.ticker, price.price, price.quote?.symbol, price.slot, price.reason);
```

Expected output:

```text
COLA 0.00014310791290546743 SOL 463266182n undefined
```

| Part | Meaning |
|---|---|
| `0.000143…` | The price **in USDC**, although the COLA pools are quoted in SOL |
| `SOL` | The quote of the feed's pools |
| `463266182n` | The slot whose pool states produced the price |
| `undefined` | `reason` is set only when `price` is `null` |

Through the Mimir API, HTTP 429 and 503 are retried twice, after `Retry-After`; a 429 that persists is `RATE_LIMITED`.

## 3. Read the exact onchain price

`getPrice` returns the feed account's own fields: status, exact bounds, validity window.

```ts
import { getPrice } from "@quantulabs/mimir-sdk/advanced";
const p = await getPrice("COLA");
console.log(p.ticker, p.status, p.live, p.price, p.quote, p.slot, p.validUntilSlot);
```

Expected output:

```text
COLA fresh true 0.000001478350516213834 SOL 463266185n 463266335n
```

`getPrice` returns the price in the feed's quote, here SOL. `mimir.price` converts it to USDC.

### `status`: can I use this price?

| `status` | Meaning | What to do |
|---|---|---|
| `"fresh"` | Valid at the slot of the read | Use it |
| `"needs-refresh"` | The last price, past `validUntilSlot` | Display it. To act on it onchain, refresh in the same transaction (step 5). |
| `"degraded"` | The last good price, carried forward by a refresh that could not compute a new one, or a price whose quote token is off its peg | Display it; do not act on it |
| `"none"` | No price; `price` is `null` | Nothing to show |

### `live`: stored or simulated?

| `live` | Meaning |
|---|---|
| `true` | The SDK simulated a refresh (nothing signed or sent): what a refresh would record now. It does this by default for any feed whose stored price is not fresh. |
| `false` | The stored feed account, also returned when the simulation cannot run |

Pass `{ live: false }` to read only the stored account. `payer` sets the simulation's fee payer; by default, `getPrices` uses the creator of the first feed that needs a simulation.

<details>
<summary>All fields of the <code>getPrice</code> result</summary>

| Field | Meaning |
|---|---|
| `feed` | Feed account address |
| `ticker` | Ticker, e.g. `COLA` |
| `kind` | `"token"` or `"index"` |
| `quote` | `"USDC"`, `"SOL"`, or the quote mint address |
| `status` | `"fresh"`, `"needs-refresh"`, `"degraded"` or `"none"` |
| `mode` | `"standard"`: the feed's recipe. `"current-point"`: one pool's price at this slot, without history; the standard recipe suits larger amounts. |
| `live` | `true`: simulated now. `false`: stored account. |
| `price` | `number` for display; `null` when `status` is `"none"` |
| `priceX64`, `lowerX64`, `upperX64` | Exact price and its bounds, Q64.64 (`bigint`) |
| `mantissa`, `exponent` | `mantissa × 10^exponent`, the program's fixed-exponent form; coarse for small prices |
| `confidenceBps`, `dispersionBps` | Confidence, and spread between pools, in basis points |
| `slot`, `validUntilSlot`, `ageSlots`, `unixTs` | When the price was recorded, until when it is valid, its age at the read |
| `generation` | The feed's generation, to pin with its address |
| `components` | Indexes only: each component's feed, quantity, price and slot |

</details>

### Read with your own connection

`decodePrice` decodes an account you fetched yourself. It checks the owner, that the account is not executable, and that the address is the feed's PDA.

```ts
import { Connection, PublicKey } from "@solana/web3.js";
import { decodePrice } from "@quantulabs/mimir-sdk/advanced";

const connection = new Connection(RPC_URL, "confirmed");
const feed = new PublicKey(FEED_ADDRESS);
const { context, value } = await connection.getAccountInfoAndContext(feed);
if (!value) throw new Error("feed not found");
const p = await decodePrice(
  { address: feed.toBase58(), owner: value.owner.toBase58(), executable: value.executable, data: value.data },
  { slot: context.slot },
);
```

Pass `generation` in the second argument to pin a feed generation. `decodePrice` always returns `live: false`.

## 4. Preview a refresh

```ts
import { simulatePrice } from "@quantulabs/mimir-sdk/advanced";
const [p] = await simulatePrice("COLA");
console.log(p.ticker, p.status, p.live, p.price);
```

Expected output:

```text
COLA fresh true 0.000001478350516213834
```

The SDK simulates the refresh and returns what it would record now. Nothing is signed or sent.

## 5. Use a fresh price onchain

Put the Mimir refresh right before your instruction, in the same transaction. Your program then reads the feed account.

```text
 one transaction
 ┌────────────────────┬─────────────────────┬──────────────────────┐
 │ compute budget     │ Mimir refresh(es)   │ your instruction(s)  │
 │                    │ in the order given  │ read the feed        │
 └────────────────────┴─────────────────────┴──────────────────────┘
                         nothing in between ─┘
```

`mimir.sendWithFreshPrice` builds, signs, sends and confirms this transaction for you ([README](../README.md#use-a-price-in-a-transaction)). To build it yourself:

```ts
import { withFreshPrice } from "@quantulabs/mimir-sdk/advanced";

const { instructions, computeUnitLimit } = await withFreshPrice({
  feeds: ["COLA"],
  instructions: [yourInstruction],
  payer: walletAddress, // base58
  rpc: RPC_URL,
});
```

| Result | Meaning |
|---|---|
| `instructions` | Compute budget, the refreshes in order, then yours, in the type you gave. SDK shape: `{ programAddress, accounts: [{ address, isSigner, isWritable }], data }`; from `@solana/kit` input each account also has its `role`. |
| `computeUnitLimit` | The refreshes' units plus yours. Your own `SetComputeUnitLimit`, if any, is merged in. |

With web3.js instructions:

```ts
import { ComputeBudgetProgram } from "@solana/web3.js";
import { refreshInstructions, toWeb3Instruction } from "@quantulabs/mimir-sdk/advanced";

const refresh = await refreshInstructions(["COLA"], { payer: wallet.publicKey.toBase58(), rpc: RPC_URL });
const instructions = [
  ComputeBudgetProgram.setComputeUnitLimit({ units: refresh.computeUnitLimit + 200_000 }),
  ...refresh.instructions.map(toWeb3Instruction),
  yourInstruction,
];
```

- Put these instructions in a Transaction V1 (`compileMimirBetaTransactionV1` in `/beta`, [ADVANCED.md](./ADVANCED.md)).
- Refreshes above 1,400,000 compute units throw `INVALID_INPUT`: split the feeds over several transactions.
- For an index whose components do not fit with it, `refresh.pre` holds the component refreshes to send first, each in its own transaction. A component the index must read in the same slot is never in `pre`: its refresh sits in `refresh.instructions`, just before the index refresh. So does a feed you list: `refresh.instructions` keeps the listed feeds in your order.
- The payer pays the Mimir refresh fee of each refresh that publishes.

The checks your program makes, and the account offsets: [ONCHAIN.md](./ONCHAIN.md).

## 6. Create a feed

Check the cost with a dry run, then create.

```ts
import { Mimir } from "@quantulabs/mimir-sdk";
const mimir = new Mimir({ wallet, rpc: process.env.SOLANA_RPC_URL });
const plan = await mimir.createFeed({ mint: MINT, dryRun: true });
console.log(plan.ticker, plan.steps.map((s) => s.kind), plan.totalLamports, plan.tariffCola, plan.warnings);
const feed = await mimir.createFeed({ mint: MINT });
```

For WIF (`MINT = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm"`), the dry run prints the ticker, then the two steps the wallet approves; the amounts are read from the chain at the time of the call:

```text
WIF [ 'buy-cola', 'create+price' ] <lamports>n <COLA> [ …warnings ]
```

```mermaid
sequenceDiagram
  participant App as Your code
  participant W as Wallet
  participant S as Solana
  App->>S: dryRun: pools, ticker, live cost
  App->>W: approval 1: buy-cola (SOL → COLA)
  W-->>S: signed, sent, finalized
  App->>W: approval 2: create+price
  W-->>S: signed, sent, finalized
  S-->>App: { state: "ready", ticker, feed, price }
```

What each step does, every option, and resuming: [CREATE.md](./CREATE.md). Errors and what to do: [ERRORS.md](./ERRORS.md).
