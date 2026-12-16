import { Connection, type ConnectionConfig } from "@solana/web3.js";
import { limited, READ_RETRY_BUDGET_MS } from "./rpc-retry.js";

/** @internal Web3 reads use the same bounded relay retry policy as Kit. */
export function rpcConnection(endpoint: string): Connection {
  const fetch: NonNullable<ConnectionConfig["fetch"]> = (...args) => limited(async () => {
    const response = await globalThis.fetch(...args);
    if (response.status === 429 || (response.status >= 500 && response.status <= 599)) {
      const headers = new Headers();
      const after = response.headers.get("retry-after");
      if (after !== null) headers.set("retry-after", after);
      await response.body?.cancel();
      throw Object.assign(new Error("RPC answered HTTP " + response.status), { context: { statusCode: response.status, headers } });
    }
    return response;
  }, READ_RETRY_BUDGET_MS);
  return new Connection(endpoint, { commitment: "confirmed", disableRetryOnRateLimit: true, fetch });
}

