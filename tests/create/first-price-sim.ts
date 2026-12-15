import { readFileSync } from 'node:fs';
import { getAddressEncoder, type Address } from '@solana/kit';
import { decodeV1ClassicFeed } from '../../src/v1/decoders.js';

const FEED = readFileSync('tests/fixtures/layout_v1/classic/reference_usdc_cpmm_m0.bin');
const COMPOSITE = readFileSync('tests/fixtures/layout_v1/composite/two_comp_reuse.bin');
/** A mainnet source ring (stamp clean, ready), readable by the strict ring decoder: the fixture's own ring is filler. */
export const MAINNET_RING = decodeV1ClassicFeed(Buffer.from((JSON.parse(readFileSync('tests/fixtures/hbyr/accounts.json', 'utf8')) as {
  accounts: Record<string, { data: string }> }).accounts['5KbBKhTFc7UmL7676Gzrm16yFwbGqk3z7ZqPNS9msXtX']!.data, 'base64')).rows[0]!.ring;
/** `ring` with its last pool confidence and spread, and a stamp of `cond` (0: clean). */
export function ringWith(ring: Uint8Array, o: Readonly<{ confidenceBps?: number; spreadBps?: number; cond?: number }> = {}) {
  const r = new Uint8Array(ring), v = new DataView(r.buffer);
  v.setUint16(104, o.confidenceBps ?? 10, true); v.setUint16(106, o.spreadBps ?? 10, true); v.setUint16(376, o.confidenceBps ?? 10, true);
  r[110] = o.cond ? 1 : 0; v.setUint16(108, o.cond ?? 0, true);
  return r;
}

/** 500 ms slots: the auto ages stay at the 150 slots the fixtures expect. */
export const slotSamples = () => ({ send: async () => [{ numSlots: 120, samplePeriodSecs: 60 }] });

/**
 * A Classic feed account at `feed` whose snapshot is a Fresh price (status 0, slot 9, mantissa `mantissa`, quote OK, price 1 ± 1%, confidence
 * 100 bps); its row's ring a readable mainnet ring (`ringWith`, default clean at 10 bps).
 */
export function firstPriceFeed(feed: Address, mantissa = 1n, status = 0, ring: Parameters<typeof ringWith>[1] = {}) {
  const bytes = new Uint8Array(FEED), view = new DataView(bytes.buffer);
  bytes.set(getAddressEncoder().encode(feed), 48);
  bytes.set(ringWith(MAINNET_RING, ring), decodeV1ClassicFeed(bytes).rows[0]!.ring.byteOffset);
  bytes[104] = status; view.setBigUint64(116, 9n, true); view.setBigUint64(188, mantissa, true);
  const u128 = (at: number, x: bigint) => { view.setBigUint64(at, x & ((1n << 64n) - 1n), true); view.setBigUint64(at + 8, x >> 64n, true); };
  u128(200, 1n << 64n); u128(216, (1n << 64n) * 99n / 100n); u128(232, (1n << 64n) * 101n / 100n);
  view.setUint16(248, 100, true); view.setUint16(250, 0, true); bytes[257] = 0;
  return bytes;
}

/** A composite account at `composite` whose snapshot is a Fresh price (status, price state, conditions and conditioned rows 0, mantissa 1). */
export function firstPriceComposite(composite: Address) {
  const bytes = new Uint8Array(COMPOSITE), view = new DataView(bytes.buffer);
  bytes.set(getAddressEncoder().encode(composite), 48);
  bytes[104] = 0; view.setBigUint64(152, 1n, true); view.setUint16(314, 0, true); bytes[318] = 0; bytes[319] = 0;
  return bytes;
}

/** The gate's last instruction is its first refresh, whose data ends before the one signature: tag87 is 106 + 8k bytes (n at +57), tag89 104 + 8w. */
const compositeGate = (wire: Uint8Array) => Array.from({ length: 10 }, (_, k) => wire.length - 64 - 106 - 8 * (k + 1))
  .some((at) => wire[at] === 87 && wire[at + 57]! >= 1 && wire[at + 57]! <= 5);

/** simulateTransaction: CREATE + first refresh succeed and every requested post-account is a Fresh feed of the gate's kind. */
export const freshFirstPrice = (wire: string, config?: { minContextSlot?: bigint; accounts?: { addresses: readonly Address[] } }) => ({ send: async () => {
  const image = compositeGate(Buffer.from(wire, 'base64')) ? firstPriceComposite : firstPriceFeed;
  return { context: { slot: config?.minContextSlot ?? 9n },
    value: { err: null, logs: [], accounts: (config?.accounts?.addresses ?? []).map((x) => ({ data: [Buffer.from(image(x)).toString('base64'), 'base64'] })) } };
} });

/** The first-price gate (its own simulation replaces the blockhash) answers Fresh; every other simulation goes to `other`. */
export const gateOr = <T>(other: (wire: string, config?: object) => T) => (wire: string, config?: { replaceRecentBlockhash?: boolean; minContextSlot?: bigint; accounts?: { addresses: readonly Address[] } }) =>
  config?.replaceRecentBlockhash ? freshFirstPrice(wire, config) as T : other(wire, config);
