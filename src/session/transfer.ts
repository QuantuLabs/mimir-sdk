import { getAddressEncoder, getProgramDerivedAddress, isOffCurveAddress, type Address } from "@solana/kit";
import { createMimir8004IdentityAdapter, type Mimir8004IdentityAdapter } from "../beta/identity8004.js";
import { buildMimirBetaCoreTransferV1 } from "../beta/mplCore.js";
import type { MimirBetaDeployment } from "../beta/deployment.js";
import type { MimirBetaInstruction } from "../beta/types.js";

export const TRANSFER_FEED_TAG = 96;
const meta = (address: Address, isWritable = false, isSigner = false) => ({ address, isSigner, isWritable });

/** The identity claim PDA of a Core asset. */
export function identityClaimAddress(programId: Address, asset: Address): Promise<readonly [Address, number]> {
  return getProgramDerivedAddress({ programAddress: programId, seeds: [new TextEncoder().encode("identity_claim"), getAddressEncoder().encode(asset)] });
}

/** Tag 96: data `[96, 1, claim bump]`, nine accounts in wire order. */
export function buildTransferFeedInstruction(args: Readonly<{ deployment: MimirBetaDeployment; creator: Address; feed: Address;
    identityClaim: Address; claimBump: number; asset: Address; agentAccount: Address; rootConfig: Address }>): MimirBetaInstruction {
  const d = args.deployment;
  return Object.freeze({ programAddress: d.mimirProgramId, data: Uint8Array.of(TRANSFER_FEED_TAG, 1, args.claimBump), accounts: Object.freeze([
    meta(args.creator, true, true), meta(args.feed, true), meta(args.identityClaim, true), meta(args.asset), meta(args.agentAccount),
    meta(args.rootConfig), meta(d.physicalCollection), meta(d.mplCoreProgramId), meta(d.systemProgramId),
  ]) }) as MimirBetaInstruction;
}

/**
 * "Transfer this feed". First transfer (no identity yet): 8004 Register + SetCollectionPointer paid by the creator, tag 96 attach and the Core
 * transfer, in one transaction with a fresh asset signer. Later transfers: one Core transfer by the live owner.
 */
export async function transferFeedInstructions(args: Readonly<{ deployment: MimirBetaDeployment; feed: Address;
    record: { creator: Address | null; identityAsset: Address | null }; sender: Address; recipient: Address; newAsset?: Address; agentUri?: string;
    identity?: Mimir8004IdentityAdapter }>): Promise<readonly MimirBetaInstruction[]> {
  const { deployment, record, sender, recipient } = args, identity = args.identity ?? createMimir8004IdentityAdapter(deployment);
  if (recipient === sender) throw new Error("Recipient is already the owner");
  if (isOffCurveAddress(recipient) || [args.feed, record.identityAsset, args.newAsset, deployment.mimirProgramId, deployment.agentRegistryProgramId,
    deployment.mplCoreProgramId, deployment.systemProgramId, deployment.physicalCollection].includes(recipient)) throw new Error("Enter a wallet address");
  const transfer = (asset: Address) => buildMimirBetaCoreTransferV1({ deployment, asset, authority: sender, payer: sender, newOwner: recipient });
  if (record.identityAsset) return [transfer(record.identityAsset)];
  if (record.creator !== sender) throw new Error("Only the creator can make the first transfer");
  const asset = args.newAsset;
  if (!asset) throw new Error("First transfer needs a new identity asset");
  const [[agentAccount], [rootConfig], [identityClaim, claimBump]] = await Promise.all([identity.deriveAgentAccount(asset), identity.deriveRootConfig(),
    identityClaimAddress(deployment.mimirProgramId, asset)]);
  return [
    await identity.buildRegister({ asset, authority: sender, agentUri: args.agentUri ?? "" }),
    await identity.buildSetCollectionPointer({ asset, authority: sender }),
    buildTransferFeedInstruction({ deployment, creator: sender, feed: args.feed, identityClaim, claimBump, asset, agentAccount, rootConfig }),
    transfer(asset),
  ];
}
