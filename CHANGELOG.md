# Changelog

## 0.3.0 (breaking)

### Renamed public symbols (no aliases)

The legacy v1 cap names are removed. Old keys fail closed where silently ignoring them could pass a check:
`MINT_ORACLE_MARKET_FLAGS.MANIPULATION_COST_LOW` throws on access, and a long-tail policy carrying
`minManipulationCostFloorNative` throws.

| Removed | Replacement |
|---|---|
| module `./manipulationCost.js` | `./feeLossVector.js` |
| `evaluateManipulationCostVector` | `evaluateFeeLossVector` |
| `computeManipulationCostVectorHash` | `computeFeeLossVectorHash` |
| `normalizeManipulationCostVectorValue` | `normalizeFeeLossVectorValue` |
| `stringifyManipulationCostVectorReport` | `stringifyFeeLossVectorReport` |
| `MANIPULATION_COST_VECTOR_HASH_DOMAIN` | `FEE_LOSS_VECTOR_HASH_DOMAIN` (value unchanged) |
| `EvaluateManipulationCostVectorArgs` | `EvaluateFeeLossVectorArgs` |
| `ManipulationCostVectorSource` | `FeeLossVectorSource` |
| `ManipulationCostVectorFailure`, `ManipulationCostVectorFailureCode` | `FeeLossVectorFailure`, `FeeLossVectorFailureCode` |
| `ManipulationCostGroupSummary` | `FeeLossGroupSummary` |
| `ManipulationCostVectorEvaluation` | `FeeLossVectorEvaluation` |
| error `InvalidManipulationCostVector` | `InvalidFeeLossVector` |
| `MINT_ORACLE_MARKET_FLAGS.MANIPULATION_COST_LOW`, flag name `MANIPULATION_COST_LOW` | `FEE_LOSS_FLOOR_LOW` (bit unchanged) |
| policy key `minManipulationCostFloorNative` | `minFeeLossFloorNative` |
| decoded `manipulationCostFloorNative`, `manipulationCostFloorNativeMin` | `feeLossFloorNative`, `feeLossFloorNativeMin` |
| decoded snapshot `manipulationCostFloor` | `attackerSetFeeLossFloorMirror` |
| decoded composite `manipulationCostFloor` | `componentMinFeeLossFloor` |
| decoded snapshot `maxRecommendedNotional` | `bandCapitalNotional` |
| decoded composite `maxRecommendedNotional` | `componentMinCapitalFloor` |
| `verifiedMaxRecommendedNotional`, `capV2VerifiedMaxRecommendedNotional` | `verifiedBandCapitalNotional`, `capV2VerifiedBandCapitalNotional` |
| `manipulationCostFloorWindow`, `minDepthTo50BpsWindow` | `sanityFeeLossFloorWindow`, `sanityMinDepthTo50BpsWindow` |

Wire bytes, account offsets and the hash domain value are unchanged.

### Refresh planner

- Split plans always use `confirmed-prep`: prep txs confirm one at a time, in order (`prepSequence`), before the consumer.
  `ordered-same-slot`, `orderedBundle`, `prepPriorityFeeLamports`, `consumerMustAcceptAgeSlots`, `componentAgeBudgetLeftSlots`
  and `consumerPriorityFeeLamports` are removed (`priorityFee: true` sizes txs with a priority fee field).
- `split` with K = 0 throws `PUBLICATION_AGE_UNSUPPORTED`; `split-publish-in-consumer` is bounded by the component age limit
  (`execution.maxPrepToConsumerSlots`), independent of K.
- `classifyMimirClassicCohort` and `MimirRefreshGroup.notReady` are removed; a simulated Custom 15 is reported as
  `stale-source-activity`, revision races as `dependency: "replan"`.
- `MimirPublishCheck.alsoRead` is replaced by the required `config`; `verifyMimirPublicationForConsumer` takes the config bytes,
  checks activity, quote status, config lifecycle/revision/registry epoch and optional feed id/exponent/plan hash, and never throws.
  `bindings` is replaced by `expected.feedId`/`priceExponent`/`planHash`.
- `needs-full-refresh` carries only `plan`. `assessMimirRefresh` reports `ready` from the stored publication before building.
- `verifyMimirPublicationForConsumer` decodes the publication with the canonical snapshot/CSP schema decoder (magic, version,
  header length) and accepts `expected.configRevision` and a list of plan hashes. `MimirRefreshGroupBuilder.publication` must
  return `expected` with `feedId` and `configRevision`; readiness refuses publications or configs not owned by `programId`.
- `MimirRefreshGroupBuilder.warmingRecovery` (set by `createMimirRefreshGroupBuilder`) classifies sampled warming as
  `needs-spaced-refreshes` by default.
- Composite CPMM components publish a spot-only tag 77 (no native observation account).
- Rent-exempt amounts are read from the Rent sysvar.
