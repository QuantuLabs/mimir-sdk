import { MimirError } from "../easy/error.js";

/** Pure session rules: deposit (§4), resume decision (§5), clean-up (§3.1) and the guard's post-state invariants (§6). No I/O. */

export const ONE_SOL = 1_000_000_000n;
export const RETURN_FEE = 10_000n;
export const FEE_BUFFER = 500_000n;
export const STEP_SLACK = 500_000n;
export const AGENT_URI_MAX = 250;
const CORE_ASSET_BASE = 107n, CORE_CREATE_FEE = 1_500_000n, AGENT_BYTES = 748n, CLAIM_BYTES = 32n, TRANSFER_FEES = 2n * 5_000n + 5_000n;

/** The first transfer's debit: Core asset with a 250 B link, 8004 agent, identity claim, two signatures and priority. */
export const firstTransferLamports = (rent: (bytes: bigint) => bigint) =>
  rent(CORE_ASSET_BASE + BigInt(AGENT_URI_MAX)) + CORE_CREATE_FEE + rent(AGENT_BYTES) + rent(CLAIM_BYTES) + TRANSFER_FEES;

export type DepositTerms = { planLamports: bigint; tokenAccountRent: bigint; rentMin0: bigint; colaIn: bigint; firstTransfer: bigint };
/** §4: the one `fund` amount, rounded up to 0.0001 SOL, and the purchase cap `colaIn × 1.05`. Refuses above 1 SOL. */
export function deposit(t: DepositTerms): { lamports: bigint; colaCap: bigint } {
  const colaCap = (t.colaIn * 105n + 99n) / 100n;
  const raw = t.planLamports + t.tokenAccountRent + t.rentMin0 + colaCap + t.firstTransfer + RETURN_FEE + FEE_BUFFER;
  const lamports = (raw + 99_999n) / 100_000n * 100_000n;
  if (lamports > ONE_SOL) throw new MimirError("SESSION_UNAVAILABLE", `the session deposit would be ${lamports} lamports, above 1 SOL`, "never");
  return { lamports, colaCap };
}

export type FeedFacts = { creatorIsSession: boolean; priced: boolean; attached: boolean; identityAsset?: string | null } | null;
export type ChainFacts = { feed: FeedFacts; pending: boolean; lamports: bigint; tokenAccounts: number; height: bigint; heights: bigint[] };
export type Action = "price" | "transfer" | "cleanup" | "wait" | "replan" | "empty" | "keep";
/** §5, in order. `pending`: a recorded signature or an unresolved funding attempt that may still land. `heights`: every stored lastValidBlockHeight and the fund deadline. */
export function decide(f: ChainFacts): Action {
  if (f.pending) return "wait";
  if (f.feed?.creatorIsSession && !f.feed.attached) {
    if (f.lamports === 0n) return "keep";
    return f.feed.priced ? "transfer" : "price";
  }
  if (f.lamports > 0n) return f.feed?.attached ? "cleanup" : "replan";
  if (f.tokenAccounts > 0) return "keep";
  return f.heights.some((h) => f.height <= h) ? "wait" : "empty";
}

export type TokenAccount = { address: string; mint: string; owner: string; amount: bigint; native: boolean; frozen: boolean; delegate: boolean; closeAuthority: boolean; lamports: bigint };
/** A complete classic SPL token account: 165 bytes, canonical COption tags (delegate, is_native, close_authority), Initialized or Frozen. Null otherwise. */
export function decodeTokenAccount(address: string, data: Uint8Array, lamports: bigint, b58: (b: Uint8Array) => string): TokenAccount | null {
  const tag = (o: number) => (data[o] === 0 || data[o] === 1) && data[o + 1] === 0 && data[o + 2] === 0 && data[o + 3] === 0;
  if (data.length !== 165 || (data[108] !== 1 && data[108] !== 2) || !tag(72) || !tag(109) || !tag(129)) return null;
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return { address, mint: b58(data.subarray(0, 32)), owner: b58(data.subarray(32, 64)), amount: v.getBigUint64(64, true),
    delegate: data[72] !== 0, frozen: data[108] === 2, native: data[109] !== 0, closeAuthority: data[129] !== 0, lamports };
}

export type CleanupInput = { accounts: TokenAccount[]; ownerAta: Record<string, { address: string; exists: boolean; frozen: boolean }>; colaMint: string;
  /** COLA raw → lamports at the purchase rate; undefined: no rate known (never burned). */
  rate?: { lamports: bigint; raw: bigint }; tokenAccountRent: bigint };
export type CleanupAction = { account: string; mint: string; do: "close" | "send" | "open+send" | "burn" | "leave"; amount: bigint; to?: string };
/** §3.1 per account. */
export function cleanupActions(c: CleanupInput): CleanupAction[] {
  return c.accounts.map((a) => {
    const base = { account: a.address, mint: a.mint, amount: a.amount };
    if (a.frozen) return { ...base, do: "leave" };
    if (a.native || a.amount === 0n) return { ...base, do: "close" };
    const ata = c.ownerAta[a.mint];
    if (ata?.exists) return ata.frozen ? { ...base, do: "leave" } : { ...base, do: "send", to: ata.address };
    if (a.mint !== c.colaMint || !ata) return { ...base, do: "leave" };
    if (!c.rate || c.rate.raw <= 0n || a.amount * c.rate.lamports / c.rate.raw > c.tokenAccountRent) return { ...base, do: "open+send", to: ata.address };
    return { ...base, do: "burn" };
  });
}

export type Snap = { lamports: bigint; owner: string; dataLength: number } | null;
export type GuardInput = {
  step: string; session: Snap; sessionBefore: Snap; tokens: (TokenAccount | null)[]; tokensBefore: (TokenAccount | null)[];
  sessionAddress: string; mints: string[]; reserve: bigint; bound: bigint; signers: string[]; allowedSigners: string[];
  colaGained?: { gained: bigint; shortfall: bigint }; asset?: { coreOwner: string | null; identityAsset: string | null; asset: string; owner: string };
};
const SYSTEM = "11111111111111111111111111111111";
/** §6: the post-state of a simulated step. Returns the broken invariant, or null. */
export function brokenInvariant(g: GuardInput): string | null {
  if (g.signers.some((s) => !g.allowedSigners.includes(s))) return "a signer outside the session and the asset";
  const before = g.sessionBefore?.lamports ?? 0n, after = g.session?.lamports ?? 0n;
  if (before - after > g.bound) return `session debit ${before - after} above the bound ${g.bound}`;
  if (g.step === "return") {
    if (after !== 0n) return "the session keeps lamports after the return";
    return null;
  }
  if (!g.session || g.session.owner !== SYSTEM || g.session.dataLength !== 0) return "the session is no longer a plain System account";
  if (after < g.reserve) return `the session keeps ${after}, under its reserve ${g.reserve}`;
  for (let i = 0; i < g.tokens.length; i++) {
    const t = g.tokens[i];
    if (!t) { if (g.tokensBefore[i] && g.step === "buy-cola") return "a session token account was closed"; continue; }
    if (t.owner !== g.sessionAddress) return "a session token account changed owner";
    if (t.delegate) return "a session token account has a delegate";
    if (t.closeAuthority) return "a session token account has a close authority";
    if (t.mint !== g.mints[i]) return "a session token account has another mint";
  }
  if (g.colaGained && g.colaGained.gained < g.colaGained.shortfall) return `COLA gained ${g.colaGained.gained} under the shortfall ${g.colaGained.shortfall}`;
  if (g.asset && (g.asset.coreOwner !== g.asset.owner || g.asset.identityAsset !== g.asset.asset)) return "the Core asset or the feed identity is not the owner's";
  return null;
}
