import type { Address } from "@solana/kit";

export type MimirBetaErrorCode =
  | "INVALID_ARGUMENT"
  | "POOL_COUNT_OUT_OF_RANGE"
  | "DUPLICATE_POOL"
  | "POOL_INELIGIBLE"
  | "POOL_STALE"
  | "UNKNOWN_CAPTURE_DESCRIPTOR"
  | "UNKNOWN_CAPTURE_ALLOCATION"
  | "AMBIGUOUS_CAPTURE_ALLOCATION"
  | "INCOMPLETE_CAPTURE_DESCRIPTOR"
  | "CAPTURE_PLAN_MISMATCH"
  | "PAIR_ORIENTATION_CONFLICT"
  | "RPC_CONTEXT_MISMATCH"
  | "ACCOUNT_NOT_FOUND"
  | "ACCOUNT_OWNER_MISMATCH"
  | "ACCOUNT_MALFORMED"
  | "PDA_MISMATCH"
  | "IDENTITY_UNVERIFIED"
  | "TRANSACTION_TOO_LARGE"
  | "PLAN_STALE"
  | "RECEIPT_MISMATCH"
  | "STAGE_ALREADY_FINALIZED"
  | "UNCHANGED_RETRY_EXHAUSTED"
  | "RECONCILIATION_CONFLICT"
  | "NO_ELIGIBLE_POOLS"
  | "CREATION_CONTEXT_REQUIRED"
  | "COLLATERAL_REQUIRED"
  | "SIMULATION_FAILED"
  | "PROGRAM_ABI_MISMATCH"
  | "TRANSACTION_MALFORMED"
  | "TOKEN_PROGRAM_PAIR_UNSUPPORTED"
  | "TOKEN_2022_POLICY_UNSUPPORTED";

export class MimirBetaError extends Error {
  constructor(
    readonly code: MimirBetaErrorCode,
    message: string,
    readonly address?: string,
  ) {
    super(`${code}:${message}`);
    this.name = "MimirBetaError";
  }
}

export interface MimirBetaCollateralFundingFacts {
  readonly authority: Address;
  readonly mint: Address;
  readonly tokenAccount: Address;
  readonly decimals: number;
  readonly requiredAmountRaw: bigint;
  readonly balanceRaw: bigint;
  readonly shortfallRaw: bigint;
  readonly accountMissing: boolean;
  readonly observedSlot: bigint;
  readonly draftHash: string;
  readonly fundingCosts?: MimirBetaFundingCosts;
}

export interface MimirBetaFundingCosts {
  readonly observedSlot: bigint;
  readonly identityLamports: bigint;
  readonly accountRentLamports: bigint;
  readonly networkFeeLamports: bigint;
  readonly protocolFeeLamports: bigint;
  readonly totalLamports: bigint;
}

export class MimirBetaCollateralRequiredError extends MimirBetaError implements MimirBetaCollateralFundingFacts {
  readonly authority: Address;
  readonly mint: Address;
  readonly tokenAccount: Address;
  readonly decimals: number;
  readonly requiredAmountRaw: bigint;
  readonly balanceRaw: bigint;
  readonly shortfallRaw: bigint;
  readonly accountMissing: boolean;
  readonly observedSlot: bigint;
  readonly draftHash: string;
  readonly fundingCosts?: MimirBetaFundingCosts;

  constructor(facts: MimirBetaCollateralFundingFacts) {
    super("COLLATERAL_REQUIRED", "creator collateral balance cannot cover remaining activation burns", facts.tokenAccount);
    this.name = "MimirBetaCollateralRequiredError";
    this.authority = facts.authority;
    this.mint = facts.mint;
    this.tokenAccount = facts.tokenAccount;
    this.decimals = facts.decimals;
    this.requiredAmountRaw = facts.requiredAmountRaw;
    this.balanceRaw = facts.balanceRaw;
    this.shortfallRaw = facts.shortfallRaw;
    this.accountMissing = facts.accountMissing;
    this.observedSlot = facts.observedSlot;
    this.draftHash = facts.draftHash;
    if (facts.fundingCosts) this.fundingCosts = Object.freeze({ ...facts.fundingCosts });
    Object.freeze(this);
  }
}

export function betaError(
  code: MimirBetaErrorCode,
  message: string,
  address?: string,
): never {
  throw new MimirBetaError(code, message, address);
}

export function explainMimirBetaTokenRefusal(code: string | null | undefined): string | null {
  return code === "TOKEN_PROGRAM_PAIR_UNSUPPORTED" || code === "TOKEN_2022_POLICY_UNSUPPORTED"
    ? "This pool's token settings aren't supported for pricing. Choose another pool."
    : null;
}
