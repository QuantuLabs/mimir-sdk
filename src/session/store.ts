import { MimirError } from "../easy/error.js";

/** One temporary session wallet. No stored state: the chain decides every step. Bigints as decimal strings. */
export type SessionRecord = {
  v: 1; address: string; key: CryptoKeyPair; owner: string; kind: "feed" | "index"; args: Record<string, unknown>;
  colaCap: string; firstTransfer: string; rate?: { lamports: string; raw: string };
  /** First-price and tariff terms fixed before funding. Older sessions authorize zero fee, zero tariff, and no downgrade. `selection`: what the
   *  session was shown, an index's components or each pool with its recipe; every plan that creates selects it. */
  sessionApproval?: { maxRefreshFeeLamports: string; reducedSecurity: boolean; tariffColaRaw?: string;
    selection?: { pools?: string[]; recipe?: string[]; components?: string[] } };
  /** `want`: the balance that proves the attempt landed. `ours`: the signed wire uses the requested blockhash. `settled`: its own signature finalized, or it is proven unable to land. `reached`: the balance reached `want` during the run, usable money but no settlement. `superseded`: a new session took over this creation; this record is only swept. */
  fund: { signature?: string; lastValidBlockHeight: string; deadlineHeight?: string; open?: boolean; openedAt?: number; want?: string; ours?: boolean; settled?: boolean; reached?: boolean; superseded?: boolean }; funded?: string;
  feed?: string; ticker?: string; done?: true; createdAt?: number;
  /** The terminal result, written before `done`: `refund` = the money came back without a delivered feed. */
  outcome?: SessionOutcome;
  /** Every Core asset address the session signed a transfer for, written before signing. */
  transferAssets?: string[];
  after: { kind: string; signature: string; lastValidBlockHeight: string }[];
};
export type SessionOutcome = { action: "transfer" | "refund" | "cleanup"; feed?: string; address: string; owner: string; kind: "feed" | "index"; id: string; finished?: boolean; returnedLamports: string; at: number;
  cause?: SessionCause };
/** Why a session returned its funds: the refusal's code and words, what it names, and its own diagnostic (`detail`), once. */
export type SessionCause = { code: string; message: string; detail?: string } & Partial<Pick<MimirError, "components" | "pools" | "size" | "rows">>;
/** `lock` runs `fn` while holding the address's lock; another holder makes it skip (undefined). */
export type SessionStore = {
  get(address: string): Promise<SessionRecord | undefined>; put(record: SessionRecord): Promise<void>; delete(address: string): Promise<void>;
  list(): Promise<SessionRecord[]>; lock<T>(address: string, fn: () => Promise<T>): Promise<T | undefined>;
};

export const unavailable = (why: string): never => { throw new MimirError("SESSION_UNAVAILABLE", `the session route is unavailable: ${why}`, "never", { hint: "Use a wallet that signs Transaction v1, or pass a sessionStore." }); };

/** In-memory store with a try-lock mutex (tests, scripts). */
export function memorySessionStore(): SessionStore {
  const map = new Map<string, SessionRecord>(), held = new Set<string>();
  return {
    get: async (a) => map.get(a), put: async (r) => { map.set(r.address, r); }, delete: async (a) => { map.delete(a); }, list: async () => [...map.values()],
    lock: async (a, fn) => { if (held.has(a)) return undefined; held.add(a); try { return await fn(); } finally { held.delete(a); } },
  };
}

/** IndexedDB (CryptoKeyPair by structured clone) with Web Locks; null outside a browser that has both. */
export function browserSessionStore(): SessionStore | null {
  const g = globalThis as { indexedDB?: IDBFactory; navigator?: { locks?: { request(n: string, o: object, fn: (l: unknown) => Promise<unknown>): Promise<unknown> } } };
  const idb = g.indexedDB, locks = g.navigator?.locks;
  if (!idb || !locks) return null;
  const db = () => new Promise<IDBDatabase>((ok, ko) => {
    const r = idb.open("mimir-sessions", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("sessions", { keyPath: "address" });
    r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
  });
  const tx = async <T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest) => {
    const d = await db();
    return new Promise<T>((ok, ko) => { const t = d.transaction("sessions", mode), q = run(t.objectStore("sessions")); t.oncomplete = () => ok(q.result as T); t.onerror = () => ko(t.error); });
  };
  return {
    get: (a) => tx("readonly", (s) => s.get(a)), put: async (r) => { await tx("readwrite", (s) => s.put(r)); }, delete: async (a) => { await tx("readwrite", (s) => s.delete(a)); },
    list: () => tx("readonly", (s) => s.getAll()),
    lock: async <T>(a: string, fn: () => Promise<T>) => locks.request(`mimir-session:${a}`, { ifAvailable: true }, async (l) => l ? fn() : undefined) as Promise<T | undefined>,
  };
}
