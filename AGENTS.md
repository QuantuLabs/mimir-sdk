# AGENTS.md: integrating Mimir with `@quantulabs/mimir-sdk`

For coding agents adding Mimir prices to an application or a Solana program.

## Facts

- Mainnet program id: `hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR` (`MIMIR_PROGRAM_IDS.mainnet`). Do not use any other id for mainnet.
- Package: `@quantulabs/mimir-sdk`, Node.js 20.18+, ESM and CJS.
- Use the root entry only. It also runs in a browser. `./advanced`, `./beta` and `./v1` are advanced and may change.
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
- Pass your own `rpc` in production, and always in a browser (the public RPC answers 403 to web pages). On the public RPC, the SDK retries HTTP 429 twice; after a few calls in a row a feed can still fall back to its stored price (`live: false`).
- `p.mode === "current-point"`: one pool's price at this slot, no history; cap what you risk on it.
- `p.price` is a `number` for display. For math, use `p.priceX64` (exact, Q64.64); `p.mantissa × 10^p.exponent` is coarse for small prices.
- `watchPrices(feeds, onPrice, { rpc })` polls `getPrices` (default every 5 s) and returns the unsubscribe function.
- When a live simulation fails, the stored price comes back with `live: false` and `liveError` set; `watchPrices` calls `onError` once per failure burst. On the public RPC, prices are often stored: check `ageSlots`.
- With your own account reads, call `decodePrice(account, { slot })`. Do not decode feed bytes by hand.

## Use a price in a transaction (onchain)

```ts
import { withFreshPrice } from "@quantulabs/mimir-sdk";
const { instructions } = await withFreshPrice({ feeds: ["COLA"], instructions: [yourIx], payer, rpc: RPC_URL });
```

- Keep the returned order. Do not insert any instruction (compute budget, ATA creation, another refresh) between the last refresh and the consumer instruction.
- `withFreshPrice` takes SDK or `@solana/web3.js` `TransactionInstruction`s and returns the same type. `simulate: true` sets the compute limit to the simulated units plus the planned refresh units.
- Pin `(p.feed, p.generation)` in your program.
- In the consumer program: check the feed account owner equals the program id, check through the Instructions sysvar that the Mimir refreshes sit just before it (with k feeds, at relative positions -k to -1, in the order given), then read the feed account. Examples: https://github.com/QuantuLabs/mimir-cookbook.
- `simulatePrice(feeds)` previews the refresh without sending.
- Onchain freshness (cookbook `fresh_at`): snapshot revision non-zero, status byte 0, quote status 0, routeability below 4, `valid_from_slot <= Clock.slot <= valid_until_slot`, lower bound non-zero. For a classic feed the refresh at −k..−1 has program id = Mimir, data[0] = 89, account 0 = the feed. A composite refresh is 87 with the composite at account 1 (account 0 = payer) and a different layout; no composite consumer example yet. A Rust consumer crate is coming.

## Create a feed (from code)

```ts
import { planFeed, createFeed } from "@quantulabs/mimir-sdk/create";
const plan = await planFeed({ payer, ticker: "MYTOK", baseMint: MINT, quote: "USDC", rpc: RPC_URL });
const receipt = await createFeed(plan, { sign: (s) => wallet.signTransaction(s.transaction.serializedTransaction), rpc: RPC_URL });
// a script: const { address: payer, keyPair } = await generateKeyPairSigner(); // @solana/kit; sign: await keyPairSigner(keyPair)
```

- Show `plan.steps`, `plan.totalLamports` and `plan.warnings` before asking for any approval; show each `step.review` before its signature.
- Two approvals by default: the COLA purchase (own transaction, paid in SOL), then CREATE with the first price. Never merge them.
- Interval recipes throw `NOT_SUPPORTED`; use `default`, `native-bounded` or `current-point`.
- `createFeed` needs your own RPC. A `pending` receipt means a step was sent and its outcome is unknown: never re-sign; call `planFeed` again later to resume.
- Costs: ticker tariff in COLA (standard COLA by ticker length: 2 letters 200,000, 3 letters 40,000, 4 letters 10,000, 5+ 4,000; set by governance, the plan returns the live value as `tariffColaRaw` / `tariffCola`; `plan.totalLamports` excludes it: the buy-cola step buys it with SOL and its review shows the SOL amount), locked rent (V1 feeds cannot be closed), network fees. No Mimir fee on the classic first price or refreshes.
- Ticker tariff (standard COLA; set by governance, the plan returns the live value):

  | letters | standard COLA |
  |---|---|
  | 2 | 200,000 |
  | 3 | 40,000 |
  | 4 | 10,000 |
  | 5+ | 4,000 |
- Composite (index): `planComposite({ payer, ticker, quote, components: [{ feed: ticker | feedId, quantity }], rpc })` then `createComposite(plan, { sign, rpc })`, same contract as `createFeed`. 2 to 5 existing classic feeds; invalid components are refused before any purchase. `plan.activationFeeLamports` is the activation fee (foreign-owner fees included); `pending`: never re-sign, `planComposite` later returns `TICKER_TAKEN` once it landed.
- Metadata (display name, image, categories) is managed in the Mimir App: https://app.mimirfeeds.io

## Errors

Catch errors and call `MimirError.from(error)`. Act on `retry`:

- `"now"`: rebuild from fresh reads, resend.
- `"after-refresh"`: the refresh is missing before your instruction.
- `"later"`: retry in a few seconds.
- `"never"`: stop; show `hint`.

## Do not

- Do not call `getProgramAccounts` yourself; resolve tickers with `getPrice`, or list every feed with `listFeeds({ rpc })` (uses `getProgramAccounts`, which some RPCs refuse).
- Do not treat `"needs-refresh"` or `"degraded"` as fresh offchain; a `live: true` result is a simulation, not an onchain state.
- Do not hardcode byte offsets offchain (use `decodePrice`). Onchain, until the Rust crate ships, copy the cookbook program's `feed` offsets and its `fresh_at` rule (README "Read the price onchain").

## Working on this repository

```bash
npm ci
npm run build
npm test
npm run typecheck
```

Docs: https://mimirfeeds.io/docs/ · App: https://app.mimirfeeds.io
