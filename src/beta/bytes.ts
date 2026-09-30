import { getAddressDecoder, getAddressEncoder, type Address } from "@solana/kit";
import { betaError } from "./errors.js";

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });
const addressEncoder = getAddressEncoder();
const addressDecoder = getAddressDecoder();

export const utf8 = (value: string): Uint8Array => utf8Encoder.encode(value);
export const decodeUtf8 = (value: Uint8Array): string => utf8Decoder.decode(value);
export const addressBytes = (value: Address): Uint8Array => Uint8Array.from(addressEncoder.encode(value));
export const bytesAddress = (value: Uint8Array): Address => addressDecoder.decode(value);

export function concatBytes(...parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a[index]! ^ b[index]!;
  return diff === 0;
}

export function isZeroBytes(value: Uint8Array): boolean {
  return value.every((byte) => byte === 0);
}

export function assertZeroBytes(value: Uint8Array, label: string): void {
  if (!isZeroBytes(value)) betaError("ACCOUNT_MALFORMED", `${label} must be zero`);
}

export function hex(value: Uint8Array): string {
  return Array.from(value, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function fromHex(value: string): Uint8Array {
  if (!/^(?:[0-9a-f]{2})*$/.test(value)) betaError("INVALID_ARGUMENT", "invalid lowercase hex");
  const out = new Uint8Array(value.length / 2);
  for (let index = 0; index < out.length; index += 1) {
    out[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return out;
}

export function base64(value: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < value.length; offset += 0x8000) {
    binary += String.fromCharCode(...value.subarray(offset, offset + 0x8000));
  }
  return globalThis.btoa(binary);
}

export function fromBase64(value: string): Uint8Array {
  let binary: string;
  try {
    binary = globalThis.atob(value);
  } catch {
    return betaError("INVALID_ARGUMENT", "invalid base64");
  }
  const out = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  if (base64(out) !== value) betaError("INVALID_ARGUMENT", "non-canonical base64");
  return out;
}

export async function sha256(value: Uint8Array): Promise<Uint8Array> {
  const crypto = globalThis.crypto;
  if (!crypto?.subtle) betaError("INVALID_ARGUMENT", "Web Crypto SHA-256 unavailable");
  const input = Uint8Array.from(value);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", input.buffer));
}

type Canonical = null | boolean | string | bigint | number | Uint8Array | readonly Canonical[] | {
  readonly [key: string]: Canonical;
};

function canonicalValue(value: Canonical): unknown {
  if (value === null || typeof value === "boolean" || typeof value === "string") return value;
  if (typeof value === "bigint") return value.toString(10);
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) betaError("INVALID_ARGUMENT", "canonical numbers must be safe integers");
    return value.toString(10);
  }
  if (value instanceof Uint8Array) return base64(value);
  if (Array.isArray(value)) return value.map((item) => canonicalValue(item));
  if (typeof value !== "object") betaError("INVALID_ARGUMENT", "unsupported canonical value");
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    betaError("INVALID_ARGUMENT", "canonical object must be plain");
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort()) {
    const member = (value as Record<string, Canonical | undefined>)[key];
    if (member === undefined) betaError("INVALID_ARGUMENT", `undefined canonical field ${key}`);
    out[key] = canonicalValue(member);
  }
  return out;
}

export function canonicalJson(value: Canonical): string {
  return JSON.stringify(canonicalValue(value));
}

export async function domainHash(domain: string, canonical: string): Promise<string> {
  return hex(await sha256(concatBytes(utf8(domain), utf8(canonical))));
}
