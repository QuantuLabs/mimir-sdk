import type { Address } from "@solana/kit";
import { betaError } from "./errors.js";

/** Current ABI2 deployment. ABI1 writers must never target this identity, even on localnet-labelled profiles. */
export const MIMIR_CURRENT_V1_PROGRAM_ID = "hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR" as Address;

export function assertMimirAbi1LegacyProgram(programId: Address): void {
  if (programId === MIMIR_CURRENT_V1_PROGRAM_ID) {
    betaError("PROGRAM_ABI_MISMATCH", "ABI1 writer is not available for the current Mimir V1 program; use the V1 builder");
  }
}
