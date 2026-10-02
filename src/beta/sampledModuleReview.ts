import type { Address } from "@solana/kit";
import { betaError } from "./errors.js";
import { bytesEqual, utf8 } from "./bytes.js";
import { deriveMimirBetaPda } from "./abi.js";
import type { MimirBetaAccount } from "./types.js";
import type { MimirBetaPlanningRpc } from "./client.js";
import { decodeMimirSampledTemporalModule, MIMIR_SAMPLED_TEMPORAL_MODULE_V4,
  mimirSampledClosureFromRing } from "../internal/sampledTemporalCore.js";

export async function sampledModuleSpecs(args: Readonly<{ specified: readonly Address[]; addresses: readonly Address[];
  writableAddresses: readonly Address[]; before: readonly (MimirBetaAccount | null)[]; after: readonly (MimirBetaAccount | null)[];
  payer: Address; programId: Address; rpc: MimirBetaPlanningRpc }>): Promise<readonly Readonly<{ kind: "account"; address: Address; transition: "create" | "write";
  ownerAfter: Address; dataLengthAfter: number; description: string; codec: "sampled-temporal-v4" }>[]> {
  const o = MIMIR_SAMPLED_TEMPORAL_MODULE_V4;
  const specified = new Set(args.specified);
  const rings = args.addresses.flatMap((address, index) => {
    const ring = args.after[index];
    return ring && ring.owner === args.programId && ring.data.length === 544 &&
      bytesEqual(ring.data.subarray(0, 8), utf8("MIMIRRNG")) ? [ring] : [];
  });
  const specs: { kind: "account"; address: Address; transition: "create" | "write"; ownerAfter: Address; dataLengthAfter: number; description: string;
    codec: "sampled-temporal-v4" }[] = [];
  for (const address of args.writableAddresses) {
    if (specified.has(address)) continue;
    let ring: MimirBetaAccount | undefined;
    for (const candidate of rings) {
      const [module] = await deriveMimirBetaPda({ programId: args.programId, seed: "source_temporal",
        values: [candidate.data.subarray(16, 48), candidate.data.subarray(48, 49), Uint8Array.of(4, 0)] });
      if (module === address) { ring = candidate; break; }
    }
    if (!ring) continue;
    const index = args.addresses.indexOf(address);
    const pre = args.before[index] ?? null; const post = args.after[index] ?? null;
    if (!post || post.owner !== args.programId || post.executable || post.data.length !== o.length) {
      betaError("PROGRAM_ABI_MISMATCH", "MTP4 module post-state differs from current ABI", address);
    }
    if (pre === null) {
      if (!args.rpc.getMinimumBalanceForRentExemption) betaError("PROGRAM_ABI_MISMATCH", "rent exemption RPC unavailable", address);
      const rent = await args.rpc.getMinimumBalanceForRentExemption(BigInt(o.length), { commitment: "finalized" }).send();
      if (BigInt(rent as bigint | number) !== post.lamports) betaError("SIMULATION_FAILED", "MTP4 module create lamports differ from rent", address);
    } else if (pre.owner !== args.programId || pre.executable || pre.data.length !== o.length || pre.lamports !== post.lamports) {
      betaError("PROGRAM_ABI_MISMATCH", "MTP4 module transition is not data-only", address);
    }
    try { decodeMimirSampledTemporalModule(post.data, mimirSampledClosureFromRing(post.data, ring.data)); } catch {
      betaError("SIMULATION_FAILED", "MTP4 module post-state fails codec validation", address);
    }
    const payerIndex = args.addresses.indexOf(args.payer);
    if (pre === null && (args.before[payerIndex]?.lamports ?? 0n) - (args.after[payerIndex]?.lamports ?? 0n) < post.lamports) {
      betaError("SIMULATION_FAILED", "MTP4 module rent not paid by the transaction payer", address);
    }
    specs.push({ kind: "account", address, transition: pre === null ? "create" : "write", ownerAfter: args.programId, dataLengthAfter: o.length,
      description: pre === null ? "create MTP4 sampled temporal module" : "advance MTP4 sampled temporal module", codec: "sampled-temporal-v4" });
  }
  return specs;
}
