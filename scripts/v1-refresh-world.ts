// Harness bridge: prepares V1 tag89/tag87 refreshes against a dumped account world.
// usage: node --import tsx scripts/v1-refresh-world.ts <world.json>
// world.json: { slot, programId, cluster, accounts: { <address>: { data b64, owner, executable, lamports } | null },
//   requests: [ { kind: "classic", feed, mode? } | { kind: "composite", composite, payer, mode? }
//     | { kind: "create-composite", payer, children, ticker, colaMint, colaAta } (N-child USDC composite, quantities 1.0, creator-owned children) ] }
import { readFileSync, writeFileSync } from "node:fs";
import type { Address } from "@solana/kit";
import bs58 from "bs58";
import { prepareMimirV1ClassicRefresh, prepareMimirV1CompositeRefresh } from "../src/v1/refresh.js";
import { decodeV1ClassicFeed } from "../src/v1/decoders.js";
import { decodeMimirBetaAdminContext } from "../src/beta/context.js";
import { buildMimirV1CreateCompositeInstruction, computeMimirV1TickerTariff, deriveMimirV1CompositeFeedId, findMimirV1AdminConfigPda, findMimirV1CompositePda,
  findMimirV1GenerationCounterPda, findMimirV1RegistryPda, findMimirV1SourceConfigAddress, findMimirV1TickerClaimPda } from "../src/v1/build.js";
import { staticConnection } from "../tests/helpers/staticConnection.js";

const world = JSON.parse(readFileSync(process.argv[2]!, "utf8"));
const read = new Set<string>();
const connection = staticConnection(world.slot, world.accounts, read);
const opts = { programId: world.programId as Address, cluster: world.cluster ?? "mainnet" };
const out = [];
const bytes = (k: string) => Buffer.from(world.accounts[k].data, "base64");
async function createComposite(r: { payer: Address; children: Address[]; ticker: string; colaMint: Address; colaAta: Address }) {
  const programId = opts.programId;
  const children = r.children.map((feed) => ({ feed, decoded: decodeV1ClassicFeed(bytes(feed), feed) }))
    .sort((a, b) => Buffer.compare(Buffer.from(a.decoded.feedId), Buffer.from(b.decoded.feedId)));
  const quoteMint = bs58.encode(children[0]!.decoded.definition.feedImage.subarray(80, 112)) as Address;
  const components = await Promise.all(children.map(async ({ decoded }) => {
    const feedId = bs58.encode(decoded.feedId) as Address;
    return { feedId, sourceConfig: (await findMimirV1SourceConfigAddress(programId, feedId, 0))[0], quantityX64: 1n << 64n };
  }));
  const feedId = await deriveMimirV1CompositeFeedId({ creator: r.payer, quoteMint, priceExponent: -8, components });
  const [[composite, targetBump], [tickerClaim, tickerBump], [generationCounter, counterBump], [adminConfig], [registry]] = await Promise.all([
    findMimirV1CompositePda(programId, feedId), findMimirV1TickerClaimPda(programId, r.ticker), findMimirV1GenerationCounterPda(programId),
    findMimirV1AdminConfigPda(programId), findMimirV1RegistryPda(programId)]);
  const admin = await decodeMimirBetaAdminContext(adminConfig, bytes(adminConfig));
  const ix = buildMimirV1CreateCompositeInstruction({ programId, payer: r.payer, composite, tickerClaim, generationCounter, adminConfig, registry,
    treasury: admin.feeTreasury, colaMint: r.colaMint, payerColaAta: r.colaAta, children: children.map(({ feed }) => ({ feed, f2CreditConsumed: true })),
    mode: 0, head: { n: children.length, s: 0, targetBump, tickerBump, counterBump }, colaAmountRaw: computeMimirV1TickerTariff(admin.collateralAmountRaw, r.ticker),
    params: { priceExponent: -8, riskTier: 0, routeabilityCap: 4, maxSnapshotAgeSlots: 150, maxComponentSnapshotAgeSlots: 120, maxComponentConfidenceBps: 200,
      maxComponentDispersionBps: 300, ticker: r.ticker, quoteMint, components: children.map(() => ({ quantityX64: 1n << 64n, ownerDestination: false, coreAsset: false })) } });
  return { instruction: ix, computeUnitLimit: 400_000, mode: "create", composite };
}
for (const r of world.requests) {
  read.clear();
  const p = r.kind === "create-composite" ? await createComposite(r) : r.kind === "classic"
    ? await prepareMimirV1ClassicRefresh(connection, r.feed, { ...opts, ...(r.mode ? { mode: r.mode } : {}) })
    : await prepareMimirV1CompositeRefresh(connection, r.composite, r.payer, { ...opts, ...(r.mode ? { mode: r.mode } : {}) });
  const prepared = { programId: p.instruction.programAddress, accounts: p.instruction.accounts.map((a) => ({ address: a.address, isSigner: a.isSigner, isWritable: a.isWritable })),
    data: Buffer.from(p.instruction.data).toString("hex"), computeUnitLimit: p.computeUnitLimit, mode: p.mode, ...("composite" in p ? { composite: p.composite } : {}) };
  out.push(prepared);
  // MIMIR_V1_FIXTURE_OUT + request `name`: an offline SDK fixture holding only the accounts this preparation read.
  if (process.env.MIMIR_V1_FIXTURE_OUT && r.name) {
    writeFileSync(`${process.env.MIMIR_V1_FIXTURE_OUT}/${r.name}.json`, JSON.stringify({ slot: world.slot, programId: world.programId, cluster: opts.cluster,
      accounts: Object.fromEntries([...read].sort().map((k) => [k, world.accounts[k] ?? null])), request: r, expected: prepared }, null, 1));
  }
}
process.stdout.write(JSON.stringify(out));
