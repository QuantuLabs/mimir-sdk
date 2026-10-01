# Mainnet registry/admin: two keys, treasury PDA

Roles: `A` = compiled bootstrap authority, `G` = governance (`admin_authority`), `T = findProtocolTreasuryPda(programId)[0]` (seeds `["protocol_treasury", u16le(1)]`, System-owned, no data). Builders are from `@quantulabs/mimir-sdk/internal/instructions`.

## In-place migration of an existing r2 registry/admin

One transaction, signed by `A` and `G`:

1. Fund `T` with at least `Rent::minimum_balance(0)` (System transfer from `A`).
2. `upsertRegistryInstruction({ payer: A, authority: A, registry, registryHeader })`, where `registryHeader` is the current on-chain registry bytes with bytes `48..80` (emergency authority) zeroed and nothing else changed (same epoch, status, masks). No governance metas. The program accepts this clear once.
3. `createUpsertAdminConfigV1Instruction({ payer: A, authority: G, adminConfig, adminConfigHeader })`, where `adminConfigHeader` is the current admin bytes with `admin_authority = G`, `fee_treasury = T`, `rent_recovery_destination = T`, `config_revision + 1`, everything else unchanged. `G` must differ from `A` and `T`.

Re-read both accounts afterwards; prepared beta packets bound to the old state hashes must be re-prepared.

## Fresh bootstrap (tags 19 + 62)

- Tag 19, payer/authority `A`: registry `authority = A`, emergency bytes zero, `status = 0` (ACTIVE), flags/reserved zero, `min_feed_config_version = 0`, `registry_epoch = 1`, reviewed adapter mask/version masks.
- Tag 62, payer `A`, authority `G`: `admin_authority = G`, `status = 1`, `collateral_required = 1`, reviewed collateral mint/amount/fee/share, `config_revision = 1`, `fee_treasury = T`, `rent_recovery_destination = T`.
- Fund `T` with at least `Rent::minimum_balance(0)` in the same plan.
- Do not create governance policy/signer/delay accounts or use tags 32/33/34 on mainnet; those builders remain for non-mainnet builds and are refused by the mainnet program.

## Treasury withdrawal (tag 84)

`createWithdrawProtocolTreasuryV1Instruction({ governanceAuthority: G, adminConfig, protocolTreasury: T, amountLamports })` builds `[84, u64le(amount)]` with metas `G (signer, writable)`, `adminConfig (readonly)`, `T (writable)`, `System Program`. Funds go to `G`; `T` keeps its rent reserve.
