import { PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { createRefreshClassicMixedBoundedSnapshotV1Instruction, type MimirConditionedNativeProofV1 } from "./instructions.js";
import { decodeFeedSnapshotHeader } from "./internal/nativeMonoRefreshCore.js";
import { classifyClassicVault, classifyToken2022Mint, classifyToken2022Vault, type Token2022ClmmAccount } from "./token2022Clmm.js";
import type { MimirMixedBoundedProofV1 } from "./types.js";

const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export interface MimirSourceTokenConditions { readonly conditions: number; readonly mask: number; readonly baseAmount: bigint; readonly quoteAmount: bigint }

/** Classifies a pool's mints and vaults; structural failures throw, conditions are returned. */
export function classifyMimirSourceTokenConditions(args: {
  readonly baseMint: Token2022ClmmAccount; readonly quoteMint: Token2022ClmmAccount;
  readonly baseVault: Token2022ClmmAccount; readonly quoteVault: Token2022ClmmAccount;
  readonly baseDecimals: number; readonly quoteDecimals: number; readonly vaultAuthority: PublicKey | string; readonly nowUnix: bigint;
}): MimirSourceTokenConditions {
  let conditions = 0, mask = 0;
  const authority = new PublicKey(args.vaultAuthority).toBase58() as Token2022ClmmAccount["address"];
  const side = (mint: Token2022ClmmAccount, vault: Token2022ClmmAccount, decimals: number) => {
    if (mint.owner === TOKEN_2022_PROGRAM) {
      const parsed = classifyToken2022Mint({ account: mint, expectedMint: mint.address, expectedDecimals: decimals, nowUnix: args.nowUnix });
      conditions |= parsed.conditions; mask |= parsed.mask;
      const held = classifyToken2022Vault({ account: vault, expectedVault: vault.address, expectedMint: mint.address,
        expectedAuthority: authority, mintPolicy: parsed.policy });
      conditions |= held.conditions;
      return held.amount;
    }
    const held = classifyClassicVault({ account: vault, expectedVault: vault.address, expectedMint: mint.address, expectedAuthority: authority });
    conditions |= held.conditions;
    return held.amount;
  };
  const baseAmount = side(args.baseMint, args.baseVault, args.baseDecimals);
  const quoteAmount = side(args.quoteMint, args.quoteVault, args.quoteDecimals);
  return { conditions, mask, baseAmount, quoteAmount };
}

export interface MimirConditionedSourceInput {
  readonly sourceConfig: PublicKey;
  readonly sourceRing: PublicKey;
  /** The source's configured tag-83 proof kind; atomic-lite spot sources use 0. */
  readonly kind: MimirMixedBoundedProofV1["kind"];
  readonly adapterVersion: number;
  /** Predicted condition word for this source (0 when healthy). */
  readonly conditions: number;
  readonly quiet?: Readonly<{ temporalModule: PublicKey; sourceProgram: PublicKey; sourceProgramData: PublicKey }>;
  /** Real prepared payload for kinds 1–3 when buildable. */
  readonly preparedProof?: Extract<MimirMixedBoundedProofV1, { oraclePubkey: Uint8Array }>;
}

export interface MimirConditionedRefreshBundle {
  readonly instructions: readonly TransactionInstruction[];
  readonly conditions: number;
  readonly conditionedSources: number;
  readonly proofs: readonly (MimirMixedBoundedProofV1 | MimirConditionedNativeProofV1)[];
  readonly expectedPrevSnapshotRevision: bigint;
  readonly expectedNewSnapshotRevision: bigint;
}

/** Builds `[77…, 83]` for a conditioned cohort. Never needs a positive price, a live module or a current native proof. */
export function buildMimirConditionedRefreshBundle(args: {
  readonly programId: PublicKey;
  readonly feedId: Uint8Array;
  readonly snapshot: PublicKey; readonly snapshotData: Uint8Array;
  readonly feedConfig: PublicKey; readonly registry: PublicKey; readonly sourcingPlan: PublicKey;
  readonly maxObservationAgeSlots: number; readonly expectedSourceSetRevision: bigint; readonly expectedPlanHash: Uint8Array;
  readonly tag77Prefixes: readonly TransactionInstruction[];
  readonly sources: readonly MimirConditionedSourceInput[];
}): MimirConditionedRefreshBundle {
  if (args.sources.length < 1 || args.sources.length > 5 || args.tag77Prefixes.length !== args.sources.length ||
      args.tag77Prefixes.some(ix => !ix.programId.equals(args.programId) || ix.data[0] !== 77)) {
    throw new Error("InvalidMimirConditionedBundle");
  }
  const conditions = args.sources.reduce((acc, source) => acc | source.conditions, 0);
  const conditionedSources = args.sources.reduce((acc, source, index) => source.conditions !== 0 ? acc | (1 << index) : acc, 0);
  if (conditions === 0) throw new Error("MimirConditionedBundleRequiresCondition");
  const data = args.snapshotData;
  if (data.length !== 512) throw new Error("InvalidMimirConditionedBundle");
  const expectedPrevSnapshotRevision = new DataView(data.buffer, data.byteOffset, data.byteLength).getBigUint64(96, true);
  if (expectedPrevSnapshotRevision > 0n) decodeFeedSnapshotHeader(data);
  const proofs = args.sources.map((source): MimirMixedBoundedProofV1 | MimirConditionedNativeProofV1 => {
    if (source.kind === 1 || source.kind === 2 || source.kind === 3) {
      if (source.preparedProof) {
        if (source.preparedProof.kind !== source.kind) throw new Error("InvalidMimirConditionedBundle");
        return source.preparedProof;
      }
      return { kind: source.kind, openingMode: "conditioned", withToken2022: source.kind !== 2 && source.adapterVersion === 1 };
    }
    return { kind: source.kind } as MimirMixedBoundedProofV1;
  });
  const tag83 = createRefreshClassicMixedBoundedSnapshotV1Instruction({
    snapshot: args.snapshot, feedConfig: args.feedConfig, registry: args.registry, sourcingPlan: args.sourcingPlan, programId: args.programId,
    sources: args.sources.map(source => ({ sourceConfig: source.sourceConfig, sourceRing: source.sourceRing,
      ...(source.quiet ? { quiet: source.quiet } : {}) })),
    refresh: { feedId: args.feedId, maxObservationAgeSlots: args.maxObservationAgeSlots, expectedPrevSnapshotRevision,
      expectedNewSnapshotRevision: expectedPrevSnapshotRevision + 1n, sourceCount: args.sources.length,
      expectedSourceSetRevision: args.expectedSourceSetRevision, expectedPlanHash: args.expectedPlanHash, proofs },
  });
  return { instructions: [...args.tag77Prefixes, tag83], conditions, conditionedSources, proofs,
    expectedPrevSnapshotRevision, expectedNewSnapshotRevision: expectedPrevSnapshotRevision + 1n };
}
