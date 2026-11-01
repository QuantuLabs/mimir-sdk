import { Connection, PublicKey } from "@solana/web3.js";

export interface StaticAccount { readonly data: string; readonly owner: string; readonly executable: boolean; readonly lamports: number }

/** A canonical V1 registry (128 B, ACTIVE) with the given classic refresh fee and owner share. */
export function v1RegistryAccount(fee = 0, share = 0): StaticAccount & { owner: string } {
  const d = new Uint8Array(128), v = new DataView(d.buffer);
  d.set(new TextEncoder().encode("MIMIRREG")); v.setUint16(10, 128, true); d.fill(4, 16, 48); v.setBigUint64(80, 0xdfn, true);
  v.setUint32(90, fee, true); v.setUint16(94, share, true); v.setBigUint64(96, 3n, true);
  return { data: Buffer.from(d).toString("base64"), owner: "", executable: false, lamports: 1_000_000 };
}
/** Fixture program ids whose registry PDA answers with a zero-fee registry when the fixture predates the fee upgrade. */
const REGISTRIES = new Map(["hMuPDstPQEb5uaYc6d5N18Rz4srL1Bewc5fYibMimiR", "hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR"].map((program) =>
  [PublicKey.findProgramAddressSync([Buffer.from("mimir_registry"), Buffer.from([0, 0])], new PublicKey(program))[0].toBase58(), program]));

/** A web3 Connection answering getAccountInfo / getMultipleAccounts from a fixed account map at one slot (missing = null); `read` collects every key asked. */
export function staticConnection(slot: number, accounts: Readonly<Record<string, StaticAccount | null>>, read = new Set<string>()): Connection {
  const connection = new Connection("http://127.0.0.1:1", "confirmed");
  const value = (key: string) => {
    read.add(key);
    const a = accounts[key] || !REGISTRIES.has(key) ? accounts[key] : { ...v1RegistryAccount(), owner: REGISTRIES.get(key)! };
    return a ? { data: [a.data, "base64"], owner: a.owner, executable: a.executable, lamports: a.lamports, rentEpoch: 0, space: Buffer.from(a.data, "base64").length } : null;
  };
  (connection as unknown as { _rpcRequest: unknown })._rpcRequest = async (method: string, params: unknown[]) => {
    const context = { slot };
    if (method === "getAccountInfo") return { jsonrpc: "2.0", id: "1", result: { context, value: value(params[0] as string) } };
    if (method === "getMultipleAccounts") return { jsonrpc: "2.0", id: "1", result: { context, value: (params[0] as string[]).map(value) } };
    throw new Error(`staticConnection: unsupported ${method}`);
  };
  return connection;
}
