# Mimir SDK

TypeScript SDK for [Mimir](https://mimirfeeds.io/docs/), a Solana oracle that calculates token and index prices onchain from liquidity-pool accounts. Each feed stores its latest price in a feed account. A refresh instruction, which anyone can send, recalculates it from the pools. A program that needs a current price puts that refresh in its own transaction, just before the instruction that reads it.

Status: beta. The subpaths `./beta` and `./v1` are advanced and may change ([docs/ADVANCED.md](./docs/ADVANCED.md)).

## Install

```bash
npm install @quantulabs/mimir-sdk
```

Node.js 20.18 or later.

## First price

```ts
import { getPrice } from "@quantulabs/mimir-sdk";
const price = await getPrice("COLA");
console.log(price.ticker, price.price, price.quote, price.status, `live=${price.live}`);
```

Save it as `first-price.mjs` and run `node first-price.mjs`:

```
COLA 0.0000018058293218325213 SOL fresh live=true
```

`getPrice` takes a ticker or a feed address. It reads mainnet through Solana's public RPC by default; pass `{ rpc }` to use your own. `getPrices([...])` reads several feeds at once. For more than one feed, pass your own RPC: on the public one, `getPrices` can be rate-limited (HTTP 429) and return the stored prices (`live: false`).

By default the read is live: when the stored price is not `fresh`, the SDK simulates the feed's refresh (never sent) and returns what it would record now, with `live: true`. If the simulation fails, you get the stored price with `live: false`. `{ live: false }` reads the stored account only.

| `status` | Meaning | What to do |
|---|---|---|
| `"fresh"` | Valid at the slot of the read | Use it |
| `"needs-refresh"` | The last price, past its validity window | Display it; to act on it, refresh in your transaction (`withFreshPrice`) |
| `"degraded"` | The last good price, carried forward by a refresh that could not calculate a new one | Display it; do not act on it |
| `"none"` | No price | Nothing to show |

`price` is a JavaScript number for display; use `priceX64` or `mantissa` × 10^`exponent` for exact math. More in [docs/QUICKSTART.md](./docs/QUICKSTART.md).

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

Instructions use the SDK shape `{ programAddress, accounts: [{ address, isSigner, isWritable }], data }`; `toWeb3Instruction` converts one for `@solana/web3.js`. Refreshing a Source Feed carries no Mimir fee; a Composite Feed refresh that records a new price pays a refresh fee in SOL ([Fees](https://mimirfeeds.io/docs/guides/fees.html)).

A program reading the feed account must check that its owner is the Mimir program id below. The [cookbook](https://github.com/QuantuLabs/mimir-cookbook) has consumer programs to start from.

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

`retry` says what to do next: `"now"` (rebuild from fresh reads and resend), `"after-refresh"` (add the refresh before your instruction), `"later"` (the price is not available yet; retry in a few slots) or `"never"`.

## Links

- Docs: https://mimirfeeds.io/docs/
- App: https://app.mimirfeeds.io
- Cookbook: https://github.com/QuantuLabs/mimir-cookbook

## License

Apache-2.0
