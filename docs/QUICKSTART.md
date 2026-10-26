# Quickstart

## Install

```bash
npm install @quantulabs/mimir-sdk
```

Node.js 20.18 or later. The package works with `import` and `require`.

## Read a price

```ts
import { getPrice } from "@quantulabs/mimir-sdk";
const p = await getPrice("COLA");
console.log(p.price, p.quote, p.status);
```

- `getPrice(feedOrTicker, { rpc? })` takes a ticker (`"COLA"`) or a feed account address. The ticker resolves through its onchain ticker account.
- `getPrices(list, { rpc? })` reads several feeds and returns the prices in the same order.
- Both read mainnet through `https://api.mainnet-beta.solana.com` by default. That endpoint is rate-limited: pass `{ rpc: "<your RPC URL>" }` in production.
- Both use `getAccountInfo` and `getMultipleAccounts` only.

A read returns the price recorded by the feed's last refresh. To act on a current price, refresh it in your transaction (below).

## The `Price` object

| Field | Meaning |
|---|---|
| `feed` | Feed account address |
| `ticker` | Ticker, e.g. `COLA` |
| `kind` | `"token"` (Source Feed) or `"index"` (Composite Feed) |
| `quote` | `"USDC"`, `"SOL"`, or the quote mint address |
| `status` | `"fresh"`: valid at the slot of the read. `"degraded"`: a price to display, not to act on (the last good price carried forward, or a price past `validUntilSlot`). `"none"`: no price |
| `price` | `number` for display; `null` when `status` is `"none"` |
| `priceX64`, `lowerX64`, `upperX64` | Exact price and its bounds, Q64.64 (`bigint`) |
| `mantissa`, `exponent` | Exact price: `mantissa × 10^exponent` |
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

Pass `generation` in the second argument to pin a specific feed generation.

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
2. check through the Instructions sysvar that the instruction just before it is the Mimir refresh of that feed;
3. read the price and its status from the feed account, and apply its own limits.

The [cookbook](https://github.com/QuantuLabs/mimir-cookbook) has consumer programs that do this.

Fees: refreshing a Source Feed carries no Mimir fee; a Composite Feed refresh that records a new price pays a refresh fee in SOL. Details: [Fees](https://mimirfeeds.io/docs/guides/fees.html).

## Preview a refresh

```ts
import { simulatePrice } from "@quantulabs/mimir-sdk";
const [p] = await simulatePrice("COLA");
```

`simulatePrice` simulates the refresh with signature verification off and returns the `Price` it would record now. Nothing is signed or sent.

## Errors

Every error the SDK throws is a `MimirError` with `code`, `name`, `retry` and `hint`. `MimirError.from(error)` classifies any error from a failed send or simulation.

| `retry` | What to do |
|---|---|
| `"now"` | Rebuild the transaction from fresh reads and resend |
| `"after-refresh"` | Put the Mimir refresh before your instruction in the same transaction |
| `"later"` | The price is not available right now; retry in a few slots |
| `"never"` | Retrying will not help; check the feed, the program id and the accounts |

SDK codes: `NOT_FOUND`, `TICKER_NOT_FOUND`, `TICKER_MISMATCH`, `NOT_A_FEED`, `WRONG_OWNER`, `EXECUTABLE`, `WRONG_ADDRESS`, `GENERATION_MISMATCH`, `CLOSED_PROGRAM`, `MALFORMED`, `INVALID_INPUT`, `RPC`, `UNKNOWN`. Program errors keep their numeric code and name.

## Program ids

`MIMIR_PROGRAM_IDS.mainnet` = `hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR`.
