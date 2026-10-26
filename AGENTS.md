# AGENTS.md: integrating Mimir with `@quantulabs/mimir-sdk`

For coding agents adding Mimir prices to an application or a Solana program.

## Facts

- Mainnet program id: `hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR` (`MIMIR_PROGRAM_IDS.mainnet`). Do not use any other id for mainnet.
- Package: `@quantulabs/mimir-sdk`, Node.js 20.18+, ESM and CJS.
- Use the root entry only. `./beta` and `./v1` are advanced and may change.
- Prices are quoted in `"USDC"`, `"SOL"` or another quote mint. Read `price.quote`; never assume USDC.

## Read a price (offchain)

```ts
import { getPrice, getPrices } from "@quantulabs/mimir-sdk";
const p = await getPrice("COLA", { rpc: RPC_URL }); // ticker or feed address
```

- Check `p.status` before using `p.price`:
  - `"fresh"`: valid now, use it;
  - `"needs-refresh"`: past its validity window; display only, or refresh in the same transaction (`withFreshPrice`) to act on it;
  - `"degraded"`: display only, do not act on it;
  - `"none"`: no price.
- `getPrice` is live by default: a non-`fresh` feed gets its refresh simulated (never sent), and `p.live` is `true` when the price comes from that simulation. `{ live: false }` reads the stored account only.
- For more than one feed, pass your own `rpc`: on the public RPC, `getPrices` can hit HTTP 429 and fall back to the stored prices (`live: false`).
- `p.price` is a `number` for display. For math, use `p.priceX64` (Q64.64) or `p.mantissa × 10^p.exponent`.
- With your own account reads, call `decodePrice(account, { slot })`. Do not decode feed bytes by hand.

## Use a price in a transaction (onchain)

```ts
import { withFreshPrice } from "@quantulabs/mimir-sdk";
const { instructions } = await withFreshPrice({ feeds: ["COLA"], instructions: [yourIx], payer, rpc: RPC_URL });
```

- Keep the returned order. Do not insert any instruction (compute budget, ATA creation, another refresh) between the last refresh and the consumer instruction.
- For `@solana/web3.js` instructions, build the list from `refreshInstructions(feeds, { payer })` and `toWeb3Instruction`: compute budget, refreshes, your instruction.
- In the consumer program: check the feed account owner equals the program id, check through the Instructions sysvar that the previous instruction is the Mimir refresh of that feed, then read the feed account. Examples: https://github.com/QuantuLabs/mimir-cookbook.
- `simulatePrice(feeds)` previews the refresh without sending.

## Errors

Catch errors and call `MimirError.from(error)`. Act on `retry`:

- `"now"`: rebuild from fresh reads, resend.
- `"after-refresh"`: the refresh is missing before your instruction.
- `"later"`: retry in a few slots.
- `"never"`: stop; show `hint`.

## Do not

- Do not call `getProgramAccounts` to find feeds; resolve tickers with `getPrice`.
- Do not treat `"needs-refresh"` or `"degraded"` as fresh offchain; a `live: true` result is a simulation, not an onchain state.
- Do not hardcode byte offsets.

## Working on this repository

```bash
npm ci
npm run build
npm test
npm run typecheck
```

Docs: https://mimirfeeds.io/docs/ · App: https://app.mimirfeeds.io
