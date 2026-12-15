# Errors

Every error the SDK throws is a `MimirError` with `code`, `message`, `hint` and `retry`. `MimirError.from(error)` turns any failed send or simulation into one, including Mimir program errors.

A refusal that names what to change also carries it in typed fields, so an app can show it without reading the message: `components` (index components, by feed address), `pools` (the pool to remove), `size` (the measured `keys` and `bytes`, `bytes` null when the accounts alone exceed the limit, and `maxKeys`, `maxBytes`) and `rows` (each pool's `index` in your `pools`, `pool`, `recipe` and `shareBps`). The original error stays in `cause`.

## `retry`

| `retry` | What to do |
|---|---|
| `"now"` | Rebuild from fresh reads and try again |
| `"later"` | The service is busy; wait (`Retry-After` gives the wait) and try again |
| `"after-refresh"` | Put the Mimir refresh before your instruction in the same transaction |
| `"never"` | Retrying will not help; fix the input |

## Codes

`retry` below is the usual value; always read it from the error.

| Code | Meaning | `retry` | What to do |
|---|---|---|---|
| `NO_WALLET` | A write without a wallet, or a browser wallet not connected | never | Pass `wallet`, or connect it first |
| `WALLET_UNSUPPORTED` | Unknown wallet shape, no Transaction v1 signing, or a custom `sign(step)` that returns something other than a `Uint8Array` | never | Use a [supported wallet](./CREATE.md#which-wallet-can-i-pass) |
| `WALLET_REJECTED` | The wallet declined; nothing was sent for this step | now | Ask again, with `after: error.signatures` |
| `REVIEW_CHANGED` | The wallet edited the transaction beyond the network fee; nothing was sent | never | Use a wallet that signs as is |
| `EXPIRED` | The approval was too slow, or the blockhash expired (« Blockhash not found ») | now | Call again with `after: error.signatures` |
| `PENDING` | A step was sent and its outcome is unknown | later | Call again with `after: error.signatures`; the COLA bought is reused. Never re-sign the step by hand. |
| `NOT_FOUND`, `TICKER_NOT_FOUND` | Unknown feed or ticker (`NOT_FOUND` through the API; `TICKER_NOT_FOUND`, or `WRONG_OWNER` for an address that is not a feed, through your RPC), a mint that is not a token, or a pool that does not hold the mint (« … is not a pool of … ») | never | Check the ticker, address, mint or pools |
| `TOKEN_AMBIGUOUS` | Several verified tokens share the symbol you gave | never | Pass the mint you mean |
| `FEED_EXISTS` | The token already has a feed (`error.feeds`) | never | Use that feed, or pass `variant: "new"` |
| `NO_POOL` | No eligible pool, none of the listed `pools` can price (each is named with its venue and reason), or no pool set meets `require` | never | Pass other `pools`, or relax `require` |
| `UNPRICEABLE` | The first price would not be fresh: a pool, or an index component (in `components`), cannot price right now, or the pools together would not publish (a pool too far from their median, too little bounded weight, price windows overlapping too briefly, bounds around the median too wide). Checked before the create step, also when CREATE and the first price take two transactions (each pool priced alone, then together). The create step was not sent; COLA already bought stays in the wallet; the numbers are in `error.cause`. | never | Choose other pools or components, or call again with `after: error.signatures` once each one prices (`simulatePrice` shows `"fresh"`) |
| `TICKER_TAKEN` | The ticker, or all 20 automatic candidates, are claimed | never | Pass another `ticker` |
| `INSUFFICIENT_SOL` | The payer cannot fund this step and the next, or has no SOL on this network (« AccountNotFound » in a simulation) | later | Fund the wallet, then call again; a dry run gives the cost |
| `SWAP_UNAVAILABLE` | The COLA purchase route could not be built, `buildSwap` included | later | Try again later |
| `NOT_SUPPORTED` | A recipe the SDK cannot create yet (interval recipes), or `cluster: "devnet"` (no devnet deployment yet) | never | Use `default`, `native-bounded` or `current-point`; use mainnet |
| `CLASSIC_NATIVE_NOT_READY` | The pool's native price history is not ready yet | later | Wait for the pool's native price history to recover (DLMM can need 240 s of connected history; one swap may not be enough), or use recipe `default` |
| `CLASSIC_BOUNDED_WEIGHT_INSUFFICIENT` | The pool mix never prices: Mimir publishes a mixed feed only when its bounded, sampled or current-point pools hold more than half its weight, and these cannot always; or a pool's weight rounds to zero beside the others. `rows` gives each pool's share | never | Pass the `weights` the message gives, remove the spot-priced pools, or price every pool the same way: all spot, or all bounded or current point |
| `COMPOSITE_CHILD_MULTI_ROW` | An index component read through its published price (a classic feed with several pools, or a one-pool Raydium CPMM native-bounded or DUAL feed beside one) that does not qualify (inactive, a sampled row, another quote); the message gives the reason, `components` its address | never | Pass a feed that qualifies, or create a single-pool one with `createFeed({ mint, pools: [onePool] })` |
| `INVALID_INPUT` | A bad argument: an `rpc` that is not an http(s) URL, `createFeed` without `rpc`, an index component that is not a live classic feed, or a legacy source-flag-2 one (in `components`), no component or more than 5, refreshes above 1,400,000 compute units, `weights` that are not one integer from 1 to 10,000 per listed pool, a `recipe` list without one entry per listed pool, or `weights` without `pools` | never | Fix the argument; for an index, [create the missing component feed](./CREATE.md#index-components) first |
| `TRANSACTION_TOO_LARGE` | A refresh does not fit one transaction (64 accounts, 4,096 bytes): an index whose refresh alone needs more (« This index needs 71 accounts to refresh; a transaction allows 64 »), an index whose current-point or DUAL components cannot refresh in its own transaction, or one component's refresh. `size` gives the measured size and the limits, `components` the component to remove first | never | Remove the component `components` names, or pick pools on fewer accounts |
| `CREATION_TOO_LARGE` | Pools whose CREATE does not fit one transaction (« 5 pools need a creation transaction of 4339 bytes and 47 accounts; one transaction allows 4096 bytes and 64 accounts. Remove the … pool … first: it adds the most (without it, …) »). `size` gives the measured size and the limits, `pools` the pool to remove first | never | Remove the pool `pools` names, or pick pools on fewer accounts |
| `RATE_LIMITED`, `CAPACITY`, `UPSTREAM_UNAVAILABLE` | The Mimir API is busy | later | Wait for `Retry-After`, or pass your own `rpc` |
| `RPC` | The RPC failed or lags a slot behind (« Minimum context slot has not been reached »), cannot measure the slot duration (no recent performance sample, and under a minute of the epoch on its Clock), or the Mimir API is unreachable | later | Retry, or use another RPC (for the slot duration, one that answers `getRecentPerformanceSamples`) |
| `PLAN_STALE` | A pool moved while the refresh was prepared, or a creation plan no longer holds (its signed step no longer simulates, nothing was sent; or a server step landed and failed, it is never sent again) | now | Rebuild and resend; for a creation, call it again (with `after: error.signatures` when present) |
| `SESSION_UNAVAILABLE` | The session route cannot run (no store/WebCrypto/legacy signer, deposit or cumulative funding above 1 SOL, or a resume needs more SOL than the session holds) | never | Use a Transaction v1 wallet, pass a `sessionStore`, or start a fresh creation |
| `SESSION_REFUNDED` | A session creation stopped before creating a feed and returned the session's remaining funds to the owner (`returnedLamports`, `colaRaw`, `burnedColaRaw`, `left`, `cause` with the stopping error's `code`, `message` and, for an index component, `components`) | never | Inspect `error.cause` and start a new creation once resolved |
| `UNKNOWN` | Anything else | — | Read `message` and `hint` |

`INSUFFICIENT_COLA` is part of the `MimirErrorCode` type but is not raised.

### Raised when reading an account with `/advanced`

All `never`: the account is not the feed you asked for.

| Code | Meaning |
|---|---|
| `TICKER_MISMATCH` | The feed's ticker is not the one asked for |
| `NOT_A_FEED`, `WRONG_OWNER`, `EXECUTABLE`, `WRONG_ADDRESS`, `MALFORMED` | The account is not a valid Mimir feed |
| `GENERATION_MISMATCH` | The feed's generation is not the pinned one |
| `CLOSED_PROGRAM` | The account belongs to a closed Mimir program id |

## Program errors

Program errors keep their numeric code and name. Without program logs, `MimirError.from(error, { instructions })` attributes a custom error to Mimir only when Mimir is the instruction at the failing index.

| Code | Meaning | `retry` |
|---|---|---|
| 40 | Mimir is paused: refresh, new BEGIN/create and final SEAL stop until the admin lifts it. Tag 94 GROW requires BEGIN and SEAL in the same transaction; reads, claims and transfers still work. | later |
| 131 | A token feed refresh lacks `[payer, System]` while the program charges a refresh fee (an SDK older than 0.10) | now |
| 132 | Refresh fee out of bounds (admin) | never |
| 133 | The live classic refresh fee exceeds the signed tag89 cap, or legacy tag89 was used with a nonzero fee. Rebuild from the current Registry; unchanged bytes cannot succeed. | now |
| 23 | A classic reclaim (tag 91) not signed by the feed's owner | never |
| 3, 24, 46 | The refresh's window or a source account was refused (`isMimirWindowRefusal`). Rebuild once; the same code on the rebuilt refresh is permanent and comes back with `retry: "never"` | now |

A legacy Meteora DLMM source-flag-2/native-quiet feed is unsupported current state. Do not retry unchanged, re-enable flag 2, rely on retired quiet proof kind 8, or rely on the retired receipt bit. Create a normal replacement feed through `createFeed` with `default` or `native-bounded`, validate its price, then migrate the consumer's pinned feed and generation. Any future stateful quiet replacement needs a persisted, pre-gap trusted anchor and a separately reviewed program/layout/economic gate; it is not a compatibility fallback.
