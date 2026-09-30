# mimir-shadow

`mimir-shadow@0.1.0` is the display-only, authenticated Mimir Shadow price engine.
It calculates from one caller-supplied coherent account snapshot and the embedded
Mimir oracle core WASM. It does not fetch, poll, persist, connect a wallet, sign,
send, trade, or create a feed.

```ts
import {
  calculateMimirShadowPrice,
  createMimirShadowSourceSet,
  formatMimirShadowPrice,
} from "mimir-shadow";

const sourceSet = createMimirShadowSourceSet(sourceSetInput);
const result = calculateMimirShadowPrice({
  sourceSet,
  snapshot,
  evaluatedAtUnixMs: Date.now(),
});

if (result.status === "live") {
  console.log(formatMimirShadowPrice(result));
}
```

`createMimirShadowSourceSet` synchronously snapshots unhashed post-creation public
identities and ordered pool read plans, validates their structure, derives every
source-set and read-plan hash, and returns a recursively frozen graph. It performs
no I/O and does not accept caller-supplied hashes.

`readMimirShadowPriceOnce` invokes the injected reader exactly once with the
source set's finalized, ordered address vector. Reader failure and every invalid,
stale, unsupported, reversed, overflowing, or noncanonical input fail closed
without price fields.

Source-set IDs use SHA-256 over `MIMIR_SHADOW_SOURCE_SET_V1\0` followed by RFC
8785 canonical JSON of the public source-set manifest (all identity and descriptor
fields, excluding `sourceSetId`, the dynamic read-plan addresses, and read-plan
hashes). Read-plan hashes use SHA-256 over `MIMIR_SHADOW_READ_PLAN_V1\0` followed
by canonical JSON of `{ sourceSetId, addresses, roles }`.

The shipped provenance manifest records the exact runner source blobs, core
commit/tree, embedded WASM hash, vector hashes, calculation-source hashes, and
deterministic engine ID.
