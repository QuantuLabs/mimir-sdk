import type { Address } from "@solana/kit";
import { addressBytes } from "../../src/beta/bytes.js";
import { mimirClassicExecutionLayout } from "../../src/beta/classicExecution.js";
import { decodeMimirFusedDescriptor, encodeMimirFusedDescriptor, mimirCompositeExecutionLayout, type MimirFusedRecipe } from "../../src/beta/compositeExecution.js";

/** Active `CompositeExecutionV1` bytes for recipes (or for a tag-88 SEAL's descriptors). */
export function compositeExecutionImage(args: { feedId: Uint8Array; cfc: Address; components: readonly MimirFusedRecipe[];
  converter?: readonly MimirFusedRecipe[]; status?: number; ringSlot?: (row: number) => bigint }): Uint8Array {
  const conv = args.converter ?? [];
  const layout = mimirCompositeExecutionLayout(args.components, conv);
  const data = new Uint8Array(layout.exactLength); const dv = new DataView(data.buffer);
  data.set(new TextEncoder().encode("MIMIRCEF")); dv.setUint16(8, 1, true); dv.setUint16(10, 128, true); dv.setUint32(12, data.length, true);
  data.set(args.feedId, 16); data.set(addressBytes(args.cfc), 48); dv.setBigUint64(112, 1n, true);
  data[120] = args.components.length; data[122] = args.status ?? 1; data[123] = conv.length;
  const b = 128 + 1_616 * args.components.length;
  layout.descriptors.forEach((d, r) => {
    const component = r < args.components.length;
    const o = component ? 128 + 1_616 * r : b + 1_824 + 944 * (r - args.components.length);
    data.set(encodeMimirFusedDescriptor(d), o); dv.setBigUint64(o + 16 + 360, 1n, true);
    dv.setBigUint64(o + (component ? 1_072 : 400) + 64, args.ringSlot?.(r) ?? 0n, true);
    const m = layout.membershipOffsets[r]!; data[m] = d.bindingWidth; data[m + 1] = d.accountsBindingVersion;
  });
  return data;
}

export function compositeExecutionImageFromSeal(seal: Uint8Array, cfc: Address): Uint8Array {
  const n = seal[34]!; const s = seal[35]!;
  const recipes = Array.from({ length: n + s }, (_, r) => decodeMimirFusedDescriptor(seal.subarray(36 + 16 * r, 52 + 16 * r)));
  return compositeExecutionImage({ feedId: seal.subarray(2, 34), cfc, components: recipes.slice(0, n), converter: recipes.slice(n) });
}

/** Active `ClassicExecutionV1` bytes for a tag-90 SEAL's descriptors (images, rings and modules zero). */
export function classicExecutionImageFromSeal(seal: Uint8Array, snapshot: Address, bump = 255): Uint8Array {
  const n = seal[34]!; const s = seal[35]!;
  const recipes = Array.from({ length: n + s }, (_, r) => decodeMimirFusedDescriptor(seal.subarray(36 + 16 * r, 52 + 16 * r)));
  const layout = mimirClassicExecutionLayout(recipes.slice(0, n), recipes.slice(n));
  const data = new Uint8Array(layout.exactLength); const dv = new DataView(data.buffer);
  data.set(new TextEncoder().encode("MIMIRCLX")); dv.setUint16(8, 1, true); dv.setUint16(10, 384, true); dv.setUint32(12, data.length, true);
  data.set(seal.subarray(2, 34), 16); data.set(addressBytes(snapshot), 48); data.fill(0xd1, 80, 112); dv.setBigUint64(112, 1n, true);
  data[120] = n; data[121] = s; data[122] = bump; data[123] = 1; dv.setUint32(124, s ? 1 : 0, true);
  layout.descriptors.forEach((d, r) => {
    data.set(encodeMimirFusedDescriptor(d), layout.rowOffsets[r]!);
    const m = layout.membershipOffsets[r]!; data[m] = d.bindingWidth; data[m + 1] = d.accountsBindingVersion;
  });
  return data;
}
