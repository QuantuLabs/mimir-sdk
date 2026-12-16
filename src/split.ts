// The server half of `skipSend`, loaded only by a split call.
import { MimirError, planAgainWhileBusy } from "./easy/error.js";
import type { Price as ChainPrice } from "./easy/price.js";
import type { Price } from "./api/client.js";
import type { CompositePlan, FeedPlan, StepToSign } from "./create/facade.js";
import type { ServerStep, StepReceiptJson } from "./mimir.js";

/** One server call of the split: send the signed step if given, then return the next unsigned step or `ready`. */
export async function serverStep({ args, payer, rpcUrl, wsUrl, rebroadcastMs, plan, prepare, bound, toUsdc }: { args: { resume?: ServerStep; signed?: string; after?: readonly StepReceiptJson[] }; payer: string; rpcUrl: string; wsUrl?: string;
  rebroadcastMs: number; plan: (payer: string) => Promise<FeedPlan | CompositePlan>; prepare: (plan: FeedPlan | CompositePlan, index: number) => Promise<StepToSign>;
  bound: (feed: string, payer: string, slot: bigint) => Promise<boolean>; toUsdc: (prices: ChainPrice[]) => Promise<Price[]> }): Promise<ServerStep> {
  const { submit, facadeRpc, admitSigned, createdAndPriced, stepJson, unsignedFromWire, wireFacts, landedBuy, shownWarnings, checkedWarnings, withSignatures, typed } = await import("./create/facade.js");
  const { base64, fromBase64 } = await import("./beta/bytes.js");
  const rpc = facadeRpc(rpcUrl), after: StepReceiptJson[] = [];
  const finalized = async (signature: string) => (await rpc.getSignatureStatuses([signature as never], { searchTransactionHistory: true }).send()).value[0];
  const landedOk = (kind: string, s: Awaited<ReturnType<typeof finalized>>) => !!s && !s.err && (s.confirmationStatus === "finalized" || kind === "child-price" && s.confirmationStatus === "confirmed");
  const kept = (receipts: readonly StepReceiptJson[]) => receipts.filter((r) => r.kind !== "child-price");
  // A buy-cola receipt may be unverified (sent, then PENDING or EXPIRED): it counts once it landed; one that never landed is bought again.
  const prior = [...new Map([...(args.resume?.after ?? []), ...(args.after ?? [])].map((r) => [r.signature, r])).values()];
  const reused = await landedBuy(rpc, prior, payer).catch((cause: MimirError) => { throw new MimirError("PENDING", cause.message, "later", { cause, signatures: kept(prior) }); });
  if (reused) after.push({ kind: "buy-cola", signature: reused.signature, slot: String(reused.slot) });
  let bought = !!reused;
  for (const r of prior) {
    if (r.kind === "buy-cola") continue;
    const status = await finalized(r.signature);
    if (!landedOk(r.kind, status)) throw new MimirError("INVALID_INPUT", `receipt ${r.signature} is not a finalized success on chain`, "never");
    after.push({ kind: r.kind, signature: r.signature, slot: String(status!.slot) });
  }
  // The full-purchase rule starts every pre-CREATE plan with buy-cola: once one landed, the next step is the one after it.
  const skip = (p: FeedPlan | CompositePlan) => bought && p.steps[0]?.kind === "buy-cola" ? 1 : 0;
  const reduced = (warnings: readonly string[] = []) => { const w = shownWarnings(warnings); return w.length ? { warnings: w } : {}; };
  const next = async (p: FeedPlan | CompositePlan): Promise<ServerStep> => {
    const child = (rs: readonly { kind: string }[]) => rs.filter((r) => r.kind === "child-price").length;
    const i = skip(p) + Math.min(child(after), child(p.steps)), step = await (prior.length || after.length ? prepare(p, i) : planAgainWhileBusy(() => prepare(p, i)));
    const reviewed = args.resume?.state === "sign" && args.resume.step.feed === p.feed ? args.resume.warnings ?? [] : [];
    return { state: "sign", after, step: stepJson(step, { feed: p.feed, steps: p.steps.slice(i) }, after.length, payer), ...reduced([...reviewed, ...checkedWarnings(p.warnings, step.unchecked)]) };
  };
  if (args.resume?.state === "sign" && args.signed) {
    const step = args.resume.step;
    if (step.payer !== payer) throw new MimirError("INVALID_INPUT", "the step's payer is not this payer", "never");
    const tx = await unsignedFromWire(step);
    const buy = (await wireFacts(fromBase64(step.transaction))).programs.includes("JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4");
    const kind = buy ? "buy-cola" : step.kind;
    if (buy) { const p = await plan(payer); if (p.steps[skip(p)]?.kind !== "buy-cola") return next(p); }
    else if (step.kind === "buy-cola") return next(await plan(payer));
    const signed = fromBase64(args.signed);
    const { signature } = await admitSigned(tx, payer, signed);
    const landed = await finalized(signature);
    let slot: bigint | number;
    if (landedOk(kind, landed)) slot = landed!.slot;
    else {
      if (landed?.err) throw new MimirError("PLAN_STALE", `${kind} ${signature} landed and failed; it is not sent again. Call again to rebuild it from fresh reads.`, "now", { cause: landed.err, signatures: kept(after) });
      if (!landed) {
        const simulated = await rpc.simulateTransaction(base64(signed) as never, { encoding: "base64", sigVerify: true, commitment: "confirmed" } as never).send()
          .catch((cause: unknown) => { throw new MimirError("RPC", `${kind}: signed simulation unavailable. This step was not sent.`, "later", { cause, signatures: kept(after) }); });
        const err = (simulated as { value?: { err?: unknown } } | undefined)?.value?.err;
        if (err) throw new MimirError("PLAN_STALE", `${kind}: the signed transaction no longer simulates (${JSON.stringify(err, (_k, v) => typeof v === "bigint" ? Number(v) : v)}); nothing was sent, call again`, "now", { signatures: kept(after) });
        if (err !== null) throw new MimirError("RPC", `${kind}: invalid signed simulation response. This step was not sent.`, "later", { signatures: kept(after) });
      }
      // A sent purchase comes back unverified (slot 0) in `signatures`: pass them as `after` and the next call checks it on chain before any new buy. Other steps carry only the verified receipts.
      const signatures = kept(buy ? [...after, { kind, signature, slot: "0", lastValidBlockHeight: String(tx.lastValidBlockHeight) }] : after);
      const sent = await submit(rpc, wsUrl ?? rpcUrl.replace(/^http/, "ws"), signed, signature, tx.lastValidBlockHeight, undefined, rebroadcastMs, undefined, kind === "child-price" ? "confirmed" : "finalized")
        .catch((cause) => { throw new MimirError("PENDING", `${kind} ${signature} was sent; its outcome is unknown`, "later", { cause, signatures }); });
      if (sent.outcome === "timeout") throw new MimirError("PENDING", `${kind} ${signature} was sent; its outcome is unknown`, "later", { signatures });
      if (sent.outcome !== "confirmed") throw new MimirError(sent.outcome === "expired" ? "EXPIRED" : "RPC", `${kind} ${signature} ${sent.outcome}`, sent.outcome === "expired" ? "now" : "later", { signatures });
      slot = sent.slot;
    }
    if (!after.some((r) => r.signature === signature)) after.push({ kind, signature, slot: String(slot) });
    if (buy) bought = true;
  }
  const feed = args.resume?.state === "sign" ? args.resume.step.feed : args.resume?.state === "ready" ? args.resume.feed : null;
  const priced = after.flatMap((r) => r.kind === "create+price" || r.kind === "first-price" ? [BigInt(r.slot)] : []);
  try {
    const slot = priced.reduce((a, b) => a > b ? a : b, 0n);
    const read = feed && priced.length ? await createdAndPriced(rpc, feed, payer, slot).then(async (p) => p && await bound(feed, payer, slot) ? p : null).catch(typed) : null;
    if (feed && read) {
      const price = (await toUsdc([read]))[0]!;
      return { state: "ready", ticker: price.ticker!, feed, price: JSON.parse(JSON.stringify(price, (_k, v) => (typeof v === "bigint" ? v.toString() : v))), signatures: after, cost: { sol: "0" }, after, ...reduced(args.resume?.warnings) };
    }
    return await next(await plan(payer));
  } catch (e) {
    throw e instanceof MimirError && !e.signatures?.length && (prior.length || after.length) ? withSignatures(e, kept(after)) : e;
  }
}
