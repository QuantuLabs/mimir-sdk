import type { Connection } from "@solana/web3.js";

export const MAINNET_BETA_GENESIS_HASH =
  "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";

export function redactRpcUrl(url: string): string {
  if (url === "<redacted>" || url.includes("<redacted>")) return url;
  try {
    const parsed = new URL(url);
    if (!["http:", "https:", "ws:", "wss:"].includes(parsed.protocol)) {
      return "<redacted-rpc-url>";
    }
    return `${parsed.origin}/<redacted>`;
  } catch {
    return "<redacted-rpc-url>";
  }
}

export async function assertMainnetConnection(
  connection: Connection,
): Promise<{ genesisHash: string; resolvedCluster: "mainnet-beta" }> {
  const genesisHash = await connection.getGenesisHash();
  if (genesisHash !== MAINNET_BETA_GENESIS_HASH) {
    throw new Error(`UnexpectedMainnetRpcGenesis:${genesisHash}`);
  }
  return { genesisHash, resolvedCluster: "mainnet-beta" };
}
