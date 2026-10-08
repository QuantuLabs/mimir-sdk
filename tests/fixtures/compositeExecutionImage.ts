import type { Address } from "@solana/kit";
import { addressBytes } from "../../src/beta/bytes.js";
import { decodeMimirFusedDescriptor, encodeMimirFusedDescriptor, mimirAdmittedRecipe, mimirCompositeExecutionLayout, type MimirFusedRecipe } from "../../src/beta/compositeExecution.js";

/** Active `CompositeExecutionV1` bytes for recipes (or for a tag-88 SEAL's descriptors). */
export function compositeExecutionImage(args: { feedId: Uint8Array; cfc: Address; components: readonly MimirFusedRecipe[];
  converter?: readonly MimirFusedRecipe[]; status?: number; ringSlot?: (row: number) => bigint;
  /** Seal-copied images per row (source, feed, plan) and the converter (feed, plan), as frozen Seal writes them. */
  images?: Readonly<{ rows: readonly Readonly<{ source: Uint8Array; feed?: Uint8Array; plan?: Uint8Array }>[]; converter?: Readonly<{ feed: Uint8Array; plan: Uint8Array }> }> }): Uint8Array {
  const conv = args.converter ?? [];
  const layout = mimirCompositeExecutionLayout(args.components, conv);
  const data = new Uint8Array(layout.exactLength); const dv = new DataView(data.buffer);
  data.set(new TextEncoder().encode("MIMIRCEF")); dv.setUint16(8, 1, true); dv.setUint16(10, 128, true); dv.setUint32(12, data.length, true);
  data.set(args.feedId, 16); data.set(addressBytes(args.cfc), 48); dv.setBigUint64(112, 1n, true);
  data[120] = args.components.length; data[122] = args.status ?? 1; data[123] = conv.length; data.fill(7, 80, 112);
  const b = 128 + 1_616 * args.components.length;
  layout.descriptors.forEach((d, r) => {
    const component = r < args.components.length;
    const o = component ? 128 + 1_616 * r : b + 1_824 + 944 * (r - args.components.length);
    data.set(encodeMimirFusedDescriptor(d), o); dv.setBigUint64(o + 16 + 360, 1n, true);
    dv.setBigUint64(o + (component ? 1_072 : 400) + 64, args.ringSlot?.(r) ?? 0n, true);
    const m = layout.membershipOffsets[r]!; data[m] = d.bindingWidth; data[m + 1] = d.accountsBindingVersion;
    const image = args.images?.rows[r];
    if (image) {
      if (component) { data.set(image.source, o + 16); data.set(image.feed!, o + 400); data.set(image.plan!, o + 752); }
      else data.set(image.source, o + 16);
      data[m + 2] = mimirAdmittedRecipe({ adapterType: d.adapterType, adapterVersion: d.adapterVersion, accountsBindingVersion: d.accountsBindingVersion,
        mode: d.mode, externalWidth: d.externalWidth, temporalKind: d.temporalKind, converterRow: !component }).bindingVariant;
    }
  });
  if (args.images?.converter) { data.set(args.images.converter.feed, b); data.set(args.images.converter.plan, b + 352); }
  return data;
}

/** Post-Seal image; with the Seal's accounts and a pre-state lookup it carries the exact Seal-copied images. */
export function compositeExecutionImageFromSeal(seal: Uint8Array, cfc: Address, sealAccounts?: readonly Address[],
  lookup?: (address: Address) => Uint8Array): Uint8Array {
  const n = seal[34]!; const s = seal[35]!;
  const recipes = Array.from({ length: n + s }, (_, r) => decodeMimirFusedDescriptor(seal.subarray(36 + 16 * r, 52 + 16 * r)));
  let images: Parameters<typeof compositeExecutionImage>[0]["images"];
  if (sealAccounts && lookup) {
    let k = 5; const rows: { source: Uint8Array; feed?: Uint8Array; plan?: Uint8Array }[] = [];
    for (let r = 0; r < n; r += 1) { rows.push({ source: lookup(sealAccounts[k]!), feed: lookup(sealAccounts[k + 1]!), plan: lookup(sealAccounts[k + 2]!) }); k += 3 + recipes[r]!.externalWidth; }
    const converter = s ? { feed: lookup(sealAccounts[k]!), plan: lookup(sealAccounts[k + 1]!) } : undefined; k += s ? 2 : 0;
    for (let j = 0; j < s; j += 1) { rows.push({ source: lookup(sealAccounts[k]!) }); k += 1 + recipes[n + j]!.externalWidth; }
    images = { rows, ...(converter ? { converter } : {}) };
  }
  return compositeExecutionImage({ feedId: seal.subarray(2, 34), cfc, components: recipes.slice(0, n), converter: recipes.slice(n), ...(images ? { images } : {}) });
}
