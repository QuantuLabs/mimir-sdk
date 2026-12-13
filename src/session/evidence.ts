import { isAddress } from "@solana/kit";
import { MimirError } from "../easy/error.js";
import { fromBase64 } from "../beta/bytes.js";

/** Strict admission of RPC answers that can lead to a clean-up, a deletion or « transfer done ». Anything malformed, partial or behind the fence: RPC, later (keep). */
export const U64_MAX = (1n << 64n) - 1n;
export const u64Ok = (n: unknown) => typeof n === "bigint" ? n >= 0n && n <= U64_MAX : typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
export const addressOk = (s: unknown) => typeof s === "string" && isAddress(s);
const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const rpcError = (why: string) => new MimirError("RPC", why, "later");
export const behind = () => rpcError("a refund read is not at or after the finalized fence");

/** A slot, height or context in the u64 domain, as a bigint. */
export function u64(n: unknown, what: string): bigint {
  if (!u64Ok(n)) throw rpcError(`a refund read returned an invalid ${what}`);
  return BigInt(n as bigint | number);
}
/** The finalized fence: slot S and its bank height h (lastValidBlockHeight = h + 150), from one answer; 0 <= h <= S. */
export function fence(e: unknown): { S: bigint; h: bigint } {
  const r = e as { context?: { slot?: unknown }; value?: { blockhash?: unknown; lastValidBlockHeight?: unknown } } | null;
  if (!isObject(r) || !isObject(r.context) || !isObject(r.value) || !addressOk(r.value.blockhash)) throw behind();
  const S = u64(r.context.slot, "slot"), h = u64(r.value.lastValidBlockHeight, "height") - 150n;
  if (h < 0n || h > S) throw rpcError("a refund read returned an impossible block height");
  return { S, h };
}
/** A read's value only when its context is a valid slot at or after S. */
export async function fenced(p: Promise<unknown>, S: bigint) {
  const r = await p as { context?: { slot?: unknown }; value?: unknown } | null;
  if (!isObject(r) || !isObject(r.context) || !u64Ok(r.context.slot) || BigInt(r.context.slot as bigint) < S) throw behind();
  if (r.value === undefined) throw rpcError("a refund read returned no value");
  return r.value;
}
/** A signature status: null (unknown), or every mandatory field: a known commitment, `err` null or a real error (a non-array object, or a non-empty string),
 * `status` Ok/Err, slot u64 at or below the context, confirmations null or u64. */
export const statusOk = (x: unknown, context: bigint = U64_MAX) => x === null || (isObject(x) && ["processed", "confirmed", "finalized"].includes(x.confirmationStatus as string)
  && (x.err === null || isObject(x.err) || (typeof x.err === "string" && x.err.length > 0)) && u64Ok(x.slot) && BigInt(x.slot as bigint) <= context
  && (x.confirmations === null || u64Ok(x.confirmations)) && canonicalStatus(x.status, x.err));
const same = (a: unknown, b: unknown) => JSON.stringify(a, (_k, v) => typeof v === "bigint" ? `${v}n` : v) === JSON.stringify(b, (_k, v) => typeof v === "bigint" ? `${v}n` : v);
/** `{Ok:null}` exactly when err is null; `{Err:X}` exactly when err is a real error, X deep-equal to it. */
const canonicalStatus = (s: unknown, err: unknown) => isObject(s) && Object.keys(s).length === 1
  && (err === null ? "Ok" in s && s.Ok === null : "Err" in s && s.Err !== null && s.Err !== undefined && same(s.Err, err));
export type Status = { err: unknown; confirmationStatus: "processed" | "confirmed" | "finalized"; slot?: unknown } | null;
/** Exactly n well-formed statuses at or after S. */
export async function statuses(p: Promise<unknown>, n: number, S: bigint): Promise<Status[]> {
  const r = await p, s = await fenced(Promise.resolve(r), S), context = BigInt((r as { context: { slot: bigint } }).context.slot);
  if (!Array.isArray(s) || s.length !== n || !s.every((x) => statusOk(x, context))) throw rpcError("the signature statuses are incomplete or malformed");
  return s as Status[];
}
export type Evidence = { lamports: bigint; owner: string; executable: boolean; data: Uint8Array } | null;
/** One account: an explicit null (absent) or a well-formed account: decodable base64 bytes, executable, space = byte length. */
export function evidence(a: unknown): Evidence {
  if (a === null) return null;
  const x = a as { lamports?: unknown; owner?: unknown; data?: unknown; executable?: unknown; space?: unknown };
  const bad = () => rpcError("a refund read returned a malformed account");
  if (!isObject(x) || !u64Ok(x.lamports) || !addressOk(x.owner) || !Array.isArray(x.data) || x.data.length !== 2 || typeof x.data[0] !== "string" || x.data[1] !== "base64"
    || typeof x.executable !== "boolean" || !u64Ok(x.space)) throw bad();
  let data: Uint8Array;
  try { data = fromBase64(x.data[0]); } catch { throw bad(); }
  if (BigInt(x.space as bigint) !== BigInt(data.length)) throw bad();
  return { lamports: BigInt(x.lamports as bigint), owner: x.owner as string, executable: x.executable, data };
}
/** Exactly n accounts at or after S. */
export async function accounts(p: Promise<unknown>, n: number, S: bigint): Promise<Evidence[]> {
  const v = await fenced(p, S);
  if (!Array.isArray(v) || v.length !== n) throw rpcError("an account read is incomplete");
  return v.map(evidence);
}
