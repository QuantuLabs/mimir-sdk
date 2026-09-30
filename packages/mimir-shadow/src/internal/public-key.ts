import { Buffer } from "buffer";
import { ed25519 } from "@noble/curves/ed25519";
import { sha256 } from "@noble/hashes/sha256";
import bs58 from "bs58";

const PDA_MARKER = new TextEncoder().encode("ProgramDerivedAddress");

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const length = parts.reduce((total, part) => total + part.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}

function isOnCurve(bytes: Uint8Array): boolean {
  try { ed25519.Point.fromHex(bytes); return true; } catch { return false; }
}

export class PublicKey {
  static readonly default = new PublicKey(new Uint8Array(32));
  readonly #bytes: Uint8Array;

  constructor(value: string | Uint8Array | PublicKey) {
    const bytes = value instanceof PublicKey ? value.toBytes() : typeof value === "string" ? bs58.decode(value) : new Uint8Array(value);
    if (bytes.length !== 32) throw new Error("Invalid public key input");
    this.#bytes = bytes;
  }

  toBytes(): Uint8Array { return new Uint8Array(this.#bytes); }
  toBuffer(): Buffer { return Buffer.from(this.#bytes); }
  toBase58(): string { return bs58.encode(this.#bytes); }
  equals(other: PublicKey): boolean {
    const right = other.#bytes;
    for (let index = 0; index < 32; index += 1) if (this.#bytes[index] !== right[index]) return false;
    return true;
  }

  static findProgramAddressSync(seeds: readonly Uint8Array[], programId: PublicKey): [PublicKey, number] {
    for (const seed of seeds) if (seed.length > 32) throw new Error("Max seed length exceeded");
    for (let bump = 255; bump >= 0; bump -= 1) {
      const digest = sha256(concat([...seeds, Uint8Array.of(bump), programId.#bytes, PDA_MARKER]));
      if (!isOnCurve(digest)) return [new PublicKey(digest), bump];
    }
    throw new Error("Unable to find a viable program address bump seed");
  }
}
