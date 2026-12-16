# Errors

Every error the SDK throws is a `MimirError` with `code`, `message`, `hint` and `retry`. `MimirError.from(error)` turns any failed send or simulation into one, Mimir program errors included.

A refusal that names what to change also carries it in typed fields, so an app can show it without parsing the message:

| Field | Holds |
|---|---|
| `components` | The index components concerned, by feed address |
| `pools` | The pool to remove first |
| `size` | The measured `keys` and `bytes` (`bytes` is `null` when the accounts alone exceed the limit), and the limits `maxKeys` and `maxBytes` |
| `rows` | Each pool of a refused mix: its `index` in your `pools`, `pool`, `recipe` and `shareBps` |
| `signatures` | The creation steps that landed before the error: pass them back as `after` |
| `feeds`, `candidates` | The existing feeds (`FEED_EXISTS`), the matching tokens (`TOKEN_AMBIGUOUS`, `NOT_FOUND`) |

The original error stays in `cause`.

## `retry`

| `retry` | What to do |
|---|---|
| `"now"` | Rebuild from fresh reads and try again |
| `"later"` | Wait (an HTTP 429 gives the wait in `Retry-After`) and try again |
| `"after-refresh"` | Put the Mimir refresh before your instruction, in the same transaction |
| `"never"` | Change the input: retrying the same call gives the same answer |

## Codes

`retry` below is the usual value; read it from the error.

| Code | Meaning | `retry` | What to do |
|---|---|---|---|
| `NO_WALLET` | A write without a wallet, or with a browser wallet not connected | never | Pass `wallet`, or connect it first |
| `WALLET_UNSUPPORTED` | A wallet the SDK cannot use for this step | never | Use a [supported wallet](./CREATE.md#which-wallet-can-i-pass) |
| `WALLET_REJECTED` | The wallet declined; nothing was sent for this step | now | Call again with `after: error.signatures` |
| `REVIEW_CHANGED` | The wallet changed the transaction beyond the network fee and its own safety checks, or a session would select other pools than the selection it holds (`sessionApproval.selection`, else its first check); nothing was sent | never | Approve the transaction as shown; for a session, review its new dry run |
| `EXPIRED` | The approval took too long (about 25 s), or the blockhash expired | now; later for a session's deposit or refund | Call again with `after: error.signatures` |
| `PENDING` | A step was sent and its outcome is unknown | later | Call again with `after: error.signatures`: the COLA bought is reused |
| `NOT_FOUND`, `TICKER_NOT_FOUND` | Unknown feed or ticker, a mint that is not a token, or a pool that does not hold the mint | never | Check the ticker, address, mint or pools |
| `TOKEN_AMBIGUOUS` | Several verified tokens share this symbol (`candidates`) | never | Pass the mint you mean |
| `FEED_EXISTS` | The token already has a feed (`feeds`) | never | Use that feed, or pass `variant: "new"` |
| `NO_POOL` | No pool can price the token, none of your `pools` can (each named with its reason), or no set meets `require` | never | Pass other `pools`, or relax `require` |
| `UNPRICEABLE` | The first price would not be fresh: a pool or a component (`components`) cannot price now, or the pools together would not publish; the numbers are in `cause`. A source still busy after the SDK's own retries gives `now`. Before creation (`never`), nothing is created and the COLA bought stays in the wallet; after it (`later`), the feed exists without a price yet. | now, never, later | `now`: call again. Otherwise choose other pools, or call again with `after: error.signatures` once each prices (`simulatePrice` in `/advanced` shows `"fresh"`) |
| `TICKER_TAKEN` | The ticker is claimed, or all 20 automatic tickers are | never | Pass another `ticker` |
| `INSUFFICIENT_SOL` | The payer cannot fund the step, or has no SOL on this network | later | Fund it, then call again; a dry run gives the cost |
| `SWAP_UNAVAILABLE` | The COLA purchase could not be built | later | Try again later |
| `NOT_SUPPORTED` | A recipe the SDK does not create, or `cluster: "devnet"` | never | Use `"default"`, `"native-bounded"` or `"current-point"` on mainnet |
| `CLASSIC_NATIVE_NOT_READY` | The pool's price history is not ready | later | Wait for it to recover (Meteora DLMM can need 240 s of connected history; one swap may not be enough), or use recipe `"default"` |
| `CLASSIC_BOUNDED_WEIGHT_INSUFFICIENT` | The pool mix would never publish: the history and current-point pools cannot always hold more than half the weight, or a pool's weight rounds to zero. `rows` gives each pool's share. | never | Pass the `weights` the message gives, remove the current-price pools, or price every pool the same way |
| `COMPOSITE_CHILD_MULTI_ROW` | An index component read through its own price does not qualify: inactive, sampled pools, or another quote. The message gives the reason, `components` the feed. | never | Pass a feed that qualifies, or create a one-pool feed: `createFeed({ mint, pools: [onePool] })` |
| `INVALID_INPUT` | A bad argument: an `rpc` that is not an http(s) URL, creation without `rpc`, an index component that is not a live token feed, no component or more than 5, a refresh above 1,400,000 compute units, `weights` or `recipe` that do not give one entry per pool | never | Fix the argument; for an index, [create the missing component](./CREATE.md#index-components) first |
| `TRANSACTION_TOO_LARGE` | A refresh does not fit one transaction (64 accounts, 64 instructions, 4,096 bytes). `size` gives the measure, `components` the component to remove first. | never | Remove that component, or pick pools on fewer accounts |
| `CREATION_TOO_LARGE` | The pools' creation does not fit one transaction. `size` gives the measure, `pools` the pool to remove first. | never | Remove that pool, or pick pools on fewer accounts |
| `RATE_LIMITED`, `CAPACITY`, `UPSTREAM_UNAVAILABLE` | The Mimir API is busy | later | Wait for `Retry-After`, or pass your own `rpc` |
| `RPC` | The RPC failed, lags behind (« Minimum context slot has not been reached »), cannot give the slot duration (`getRecentPerformanceSamples`), or the Mimir API is unreachable | later | Retry, or use another RPC |
| `PLAN_STALE` | A pool moved while the refresh was built, or a creation plan no longer holds; nothing was sent | now | Rebuild; for a creation, call again (with `after: error.signatures` when present) |
| `SESSION_UNAVAILABLE` | The session route cannot run: no session store, a wallet that cannot sign the funding transfer, or a deposit above 1 SOL | never | Pass a `sessionStore`, or use a wallet that signs Transaction v1 |
| `SESSION_REFUNDED` | A session creation stopped before creating the feed and returned the funds (`returnedLamports`); `cause` gives the stopping error | never | Read `cause`, then start a new creation |
| `UNKNOWN` | Anything else | never | Read `message` and `hint` |

A feed the SDK reports as a « legacy source-flag-2 feed » uses a retired format: it cannot be refreshed or used in an index. Create a new feed for the token and point your program to it.

### Reading an account with `/advanced`

These answer `never`: the account is not the feed you asked for.

| Code | Meaning |
|---|---|
| `TICKER_MISMATCH` | The feed's ticker is not the one asked for |
| `NOT_A_FEED`, `WRONG_OWNER`, `EXECUTABLE`, `WRONG_ADDRESS`, `MALFORMED` | The account is not a valid Mimir feed |
| `GENERATION_MISMATCH` | The feed's generation is not the pinned one |
| `CLOSED_PROGRAM` | The account belongs to a closed Mimir program id |

## Program errors

A Mimir program error keeps its number as `code` and its name as `name`. Without program logs, `MimirError.from(error, { instructions })` attributes a custom error to Mimir only when Mimir is the failing instruction.

| Code | Name | Meaning | `retry` |
|---|---|---|---|
| 14 | `StaleSnapshot` | The price is too old for this instruction | after-refresh |
| 3, 24, 46 | `InvalidAccountOwner`, `ReadonlyAccount`, `InvalidSourceConfig` | The refresh's window or a source account was refused. Rebuild once (`isMimirWindowRefusal`); the same code on the rebuilt refresh comes back with `retry: "never"`. | now |
| 23 | `MissingRequiredSignature` | Reclaiming a feed's excess rent needs its owner's signature | never |
| 40 | `RegistryNotActive` | Mimir is paused: prices, refreshes and creations wait for the admin to lift the pause. Reads, claims and transfers still work. | later |
| 131 | `ClassicRefreshFeeAccountsMissing` | The refresh needs the fee payer and the System program after its accounts | now |
| 132 | `RefreshFeeOutOfBounds` | A refresh fee above 1,000,000 lamports, or an owner share above 10,000 bps | never |
| 133 | `ClassicRefreshFeeCapExceeded` | The refresh fee is above the maximum the transaction signed, or the transaction signed none | now |

For 131 and 133, rebuild the refresh with the current SDK: it reads the live fee.

The other codes answer `now` for 15, 50, 56 and 59; `later` for 16, 28 to 33, 93, 129 and 130; `never` otherwise.
