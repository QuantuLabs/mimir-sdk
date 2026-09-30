# AGENTS.md - mimir-sdk

## Source of truth boundaries

`mimir-sdk` is the source of truth for Mimir protocol semantics.

- Own Mimir program error codes, names, parsing, retry classifications, and Mimir-specific user-facing explanations.
- Own Mimir account layouts, instruction layouts, PDA derivations, source adapters, oracle math, TWAP/depth calculations, and on-chain compatibility constants.
- When another repo needs to understand a Mimir error or behavior, expose a typed helper from `mimir-sdk` instead of duplicating the mapping elsewhere.
- Keep workflow/product context out of this package except as explicit, narrow options on exported helpers, for example `action: "activation"` when formatting a Mimir error.
- Do not encode Colada activation/trading workflow policy here. Mimir helpers should explain Mimir conditions; Colada decides how those conditions affect its flows.

If a change updates the meaning of a Mimir program error, account field, instruction, source adapter, native TWAP rule, or oracle policy invariant, make the canonical change here first, add focused tests here, then update consumers.
