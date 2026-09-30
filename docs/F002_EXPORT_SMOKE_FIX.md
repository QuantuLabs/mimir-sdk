# F-002 export smoke fix

ROOT CAUSE: `src/publicInstructions.ts` leaked three instruction helpers that `scripts/package-export-smoke.ts:158-165` marks as internal: `encodeInitFeedTwapFromRingsData`, `createInitFeedTwapFromRingsInstruction`, and `createRefreshSnapshotFromTwapInstruction`.

FIX: Removed those leaked exports from the package public instruction export block at `src/publicInstructions.ts:10`.

CHECK GREEN: yes, `npm run check` passed.
