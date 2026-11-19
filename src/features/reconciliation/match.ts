import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { formatCedis } from "@/lib/utils";

/**
 * Paystack payout matching: the key anti-theft check. Pure, so it can be tested without a database.
 *
 * Every payout Paystack sends to the inn's bank must equal the confirmed Paystack payments in the app minus fees.
 * Paystack amounts are pesewas (whole numbers); app amounts are cedis. Everything is compared in pesewas, exactly.
 *
 * Problems found:
 *  - in Paystack but not in the app (no app payment with that reference), or from another system on the same account;
 *  - Paystack took the money but the app still shows the payment as waiting or failed;
 *  - amounts or currency that differ;
 *  - a payout whose total is not the sum of its payments minus fees (and anything else Paystack took off);
 *  - a payout we could not load in full;
 *  - a payment the app confirmed that is in no payout after UNSETTLED_DAYS days.
 * Bank transfers never go through Paystack: they are listed apart, checked by the second-person confirmation.
 */

/** A confirmed Paystack payment not in any payout after this many days is a problem. */
export const UNSETTLED_DAYS = 3;
export const APP_REF_PREFIX = "MCI-PS-";

export interface PsSettlement {
  id: string;
  status: string;
  currency: string;
  /** Pesewas: what guests paid. */
  totalProcessed: number | null;
  /** Pesewas: Paystack's fees. */
  totalFees: number | null;
  /** Pesewas: anything else Paystack took off. */
  deductions: number | null;
  totalAmount: number | null;
  /** Pesewas: what reached the bank. */
  effectiveAmount: number | null;
  settlementDate: string | null;
  itemCount: number;
  itemTotal: number | null;
}

export interface PsTransaction {
  paystackId: string;
  /** null for a successful transaction not (yet) in a payout. */
  settlementId: string | null;
  reference: string;
  /** Pesewas. */
  amount: number;
  fees: number | null;
  currency: string;
  status: string;
  paidAt: string | null;
}

export interface AppPayment {
  id: string;
  reference: string;
  /** Cedis. */
  amount: number;
  status: string;
  method: string;
  viaPaystack: boolean;
  confirmedAt: string | null;
  createdAt: string;
  guest: string;
  reservationId: string | null;
  receiptNo: string;
}

export type ItemState = "ok" | "not_in_app" | "other_system" | "not_confirmed" | "amount_mismatch";

export interface MatchedItem {
  item: PsTransaction;
  payment: AppPayment | null;
  state: ItemState;
}

export type ProblemKind =
  | "not_in_app"
  | "other_system"
  | "not_confirmed"
  | "amount_mismatch"
  | "payout_total"
  | "payout_deductions"
  | "payout_incomplete"
  | "not_in_payout";

export interface ReconProblem {
  /** Stable: the same problem always has the same id (so "Seen" sticks on the attention list). */
  id: string;
  kind: ProblemKind;
  sentence: string;
  settlementId: string | null;
  reference: string | null;
  reservationId: string | null;
  at: string;
}

export interface PayoutCheck {
  settlement: PsSettlement;
  items: MatchedItem[];
  problems: ReconProblem[];
  /** Pesewas that reached (or will reach) the bank. */
  paid: number;
}

export interface Reconciliation {
  payouts: PayoutCheck[];
  /** Problems not tied to one payout: paid on Paystack but not right in the app, or confirmed but never paid out. */
  loose: ReconProblem[];
  bankTransfers: AppPayment[];
  problems: ReconProblem[];
}

export interface ReconInputs {
  settlements: PsSettlement[];
  /** Transactions inside payouts. */
  items: PsTransaction[];
  /** Successful Paystack transactions of the window, settled or not. */
  transactions: PsTransaction[];
  payments: AppPayment[];
  /** The oldest moment the copied Paystack data covers. Payments older than this are not judged. Null: never synced. */
  coveredFrom: string | null;
}

export const refKey = (ref: string | null | undefined) => String(ref ?? "").trim().toLowerCase();
export const toPesewas = (cedis: number) => Math.round(cedis * 100);
export const fromPesewas = (p: number) => p / 100;
const money = (p: number) => formatCedis(fromPesewas(p));
const day = (iso: string | null) => (iso ? format(parseISO(iso), "EEE d MMM") : "an unknown day");
const STATE_WORD: Record<string, string> = { pending: "waiting", failed: "failed", cancelled: "cancelled", void: "void" };

function matchItem(item: PsTransaction, byRef: Map<string, AppPayment>): MatchedItem {
  const payment = byRef.get(refKey(item.reference)) ?? null;
  if (!payment) {
    const ours = item.reference.toUpperCase().startsWith(APP_REF_PREFIX);
    return { item, payment, state: ours ? "not_in_app" : "other_system" };
  }
  if (toPesewas(payment.amount) !== item.amount || item.currency.toUpperCase() !== "GHS") return { item, payment, state: "amount_mismatch" };
  if (payment.status !== "confirmed") return { item, payment, state: "not_confirmed" };
  return { item, payment, state: "ok" };
}

function itemProblem(m: MatchedItem, settlementId: string | null): ReconProblem | null {
  const { item, payment } = m;
  const base = {
    settlementId,
    reference: item.reference,
    reservationId: payment?.reservationId ?? null,
    at: item.paidAt ?? new Date(0).toISOString(),
  };
  const id = `recon:${m.state}:${item.paystackId}`;
  switch (m.state) {
    case "ok":
      return null;
    case "not_in_app":
      return { ...base, id, kind: "not_in_app", sentence: `Paystack took ${money(item.amount)} (reference ${item.reference}) that is not in the app.` };
    case "other_system":
      return {
        ...base,
        id,
        kind: "other_system",
        sentence: `Paystack took ${money(item.amount)} (reference ${item.reference || "none"}) that did not come from this app.`,
      };
    case "not_confirmed":
      return {
        ...base,
        id,
        kind: "not_confirmed",
        sentence: `Paystack took ${money(item.amount)} from ${payment!.guest}, but the app still shows that payment as ${STATE_WORD[payment!.status] ?? payment!.status}.`,
      };
    case "amount_mismatch": {
      const cur = item.currency.toUpperCase() !== "GHS" ? ` in ${item.currency}` : "";
      return {
        ...base,
        id,
        kind: "amount_mismatch",
        sentence: `${payment!.guest}: the app says ${formatCedis(payment!.amount)}, Paystack says ${money(item.amount)}${cur}.`,
      };
    }
  }
}

export function checkPayout(s: PsSettlement, items: PsTransaction[], byRef: Map<string, AppPayment>): PayoutCheck {
  const matched = items.map((i) => matchItem(i, byRef));
  const problems: ReconProblem[] = matched.map((m) => itemProblem(m, s.id)).filter((p): p is ReconProblem => p !== null);
  const at = s.settlementDate ?? new Date(0).toISOString();
  const base = { settlementId: s.id, reference: null, reservationId: null, at };

  const gross = items.reduce((t, i) => t + i.amount, 0);
  const fees = items.reduce((t, i) => t + (i.fees ?? 0), 0);
  const deductions = s.deductions ?? 0;
  const paid = s.effectiveAmount ?? s.totalAmount ?? gross - fees - deductions;

  const incomplete = s.itemTotal != null && s.itemCount < s.itemTotal;
  if (incomplete) {
    problems.push({
      ...base,
      id: `recon:incomplete:${s.id}:${s.itemCount}`,
      kind: "payout_incomplete",
      sentence: `Only ${s.itemCount} of the ${s.itemTotal} payments in the ${day(s.settlementDate)} payout could be loaded. Tap Check now again.`,
    });
  } else {
    const expected = gross - fees - deductions;
    const grossOff = s.totalProcessed != null && s.totalProcessed !== gross;
    if (expected !== paid || grossOff) {
      problems.push({
        ...base,
        id: `recon:total:${s.id}:${paid}:${expected}`,
        kind: "payout_total",
        sentence: `The ${day(s.settlementDate)} payout of ${money(paid)} does not add up: its payments minus fees come to ${money(expected)}.`,
      });
    }
  }
  if (deductions > 0) {
    problems.push({
      ...base,
      id: `recon:deductions:${s.id}`,
      kind: "payout_deductions",
      sentence: `Paystack took ${money(deductions)} off the ${day(s.settlementDate)} payout (refunds or disputes). Check what it was for.`,
    });
  }
  return { settlement: s, items: matched, problems, paid };
}

export function reconcile(input: ReconInputs, now: Date = new Date()): Reconciliation {
  const paystackPayments = input.payments.filter((p) => p.viaPaystack);
  const byRef = new Map(paystackPayments.map((p) => [refKey(p.reference), p]));

  const itemsBySettlement = new Map<string, PsTransaction[]>();
  for (const i of input.items) {
    if (!i.settlementId) continue;
    const list = itemsBySettlement.get(i.settlementId) ?? [];
    list.push(i);
    itemsBySettlement.set(i.settlementId, list);
  }
  const payouts = [...input.settlements]
    .sort((a, b) => (b.settlementDate ?? "").localeCompare(a.settlementDate ?? ""))
    .map((s) => checkPayout(s, itemsBySettlement.get(s.id) ?? [], byRef));

  const settledRefs = new Set(input.items.map((i) => refKey(i.reference)));
  const loose: ReconProblem[] = [];

  // Paystack took it, it is not in a payout yet, and the app does not have it right.
  for (const t of input.transactions) {
    if (settledRefs.has(refKey(t.reference)) || t.status !== "success") continue;
    const p = itemProblem(matchItem(t, byRef), null);
    if (p) loose.push(p);
  }

  // The app confirmed it, but no payout has it after UNSETTLED_DAYS days.
  if (input.coveredFrom) {
    for (const p of paystackPayments) {
      if (p.status !== "confirmed" || settledRefs.has(refKey(p.reference))) continue;
      const when = p.confirmedAt ?? p.createdAt;
      if (when < input.coveredFrom) continue;
      const days = differenceInCalendarDays(now, new Date(when));
      if (days < UNSETTLED_DAYS) continue;
      loose.push({
        id: `recon:unsettled:${p.id}`,
        kind: "not_in_payout",
        sentence: `${p.guest} paid ${formatCedis(p.amount)} on ${day(when)}, and it is not in any Paystack payout ${days} days later.`,
        settlementId: null,
        reference: p.reference,
        reservationId: p.reservationId,
        at: when,
      });
    }
  }

  const bankTransfers = input.payments
    .filter((p) => !p.viaPaystack && p.method === "bank_transfer")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return { payouts, loose, bankTransfers, problems: [...payouts.flatMap((p) => p.problems), ...loose] };
}

/** "Paid to your bank on Tue 19 Nov: GH₵ 478.20, all 12 payments match" */
export function payoutHeadline(p: PayoutCheck): string {
  const s = p.settlement;
  const status = s.status.toLowerCase();
  const lead =
    status === "success"
      ? `Paid to your bank on ${day(s.settlementDate)}`
      : status === "failed"
        ? `Payout of ${day(s.settlementDate)} failed`
        : `On its way to your bank (${day(s.settlementDate)})`;
  const n = p.items.length;
  const tail =
    p.problems.length > 0
      ? `${p.problems.length} ${p.problems.length === 1 ? "problem" : "problems"} to look at`
      : n === 0
        ? "no payments listed"
        : n === 1
          ? "the 1 payment matches"
          : `all ${n} payments match`;
  return `${lead}: ${money(p.paid)}, ${tail}`;
}

export interface PayoutStatus {
  /** "good": nothing wrong; "bad": something to look at; "none": nothing checked or nothing to check. */
  tone: "good" | "bad" | "none";
  /** One plain sentence with a count, for the top of the page (no full stop, it stands alone). */
  sentence: string;
  /** What to do next, when there is something to do. */
  next?: string;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const itemsIn = (ps: PayoutCheck[]) => ps.reduce((t, p) => t + p.items.length, 0);

/**
 * The one sentence that leads the payout page, from the match results:
 * "All 14 payments arrived in your bank", "2 payments have not been paid out yet", "Nothing to check yet".
 * `synced` is false until Paystack has been read at least once.
 */
export function payoutStatus(r: Reconciliation, synced: boolean): PayoutStatus {
  if (!synced) return { tone: "none", sentence: "Not checked with Paystack yet", next: "Tap Check now to ask Paystack." };
  const look = "Open the list below and look at each one.";
  const problems = r.problems.length;
  if (problems > 0) {
    const unpaid = r.problems.filter((p) => p.kind === "not_in_payout").length;
    const other = problems - unpaid;
    const notPaid = count(unpaid, "payment has not been paid out yet", "payments have not been paid out yet");
    const wrong = count(other, "thing does not match", "things do not match");
    return {
      tone: "bad",
      sentence: other === 0 ? notPaid : unpaid === 0 ? wrong : `${notPaid}, and ${wrong}`,
      next: look,
    };
  }
  const status = (p: PayoutCheck) => p.settlement.status.toLowerCase();
  const failed = r.payouts.filter((p) => status(p) === "failed").length;
  if (failed > 0) return { tone: "bad", sentence: count(failed, "payout to your bank failed", "payouts to your bank failed"), next: look };
  const arrived = itemsIn(r.payouts.filter((p) => status(p) === "success"));
  const onTheWay = itemsIn(r.payouts.filter((p) => status(p) !== "success"));
  if (arrived + onTheWay === 0) return { tone: "none", sentence: "Nothing to check yet" };
  if (onTheWay === 0)
    return { tone: "good", sentence: arrived === 1 ? "The 1 payment arrived in your bank" : `All ${arrived} payments arrived in your bank` };
  if (arrived === 0)
    return { tone: "good", sentence: `${count(onTheWay, "payment is", "payments are")} on the way to your bank, and ${onTheWay === 1 ? "it matches" : "all match"}` };
  return {
    tone: "good",
    sentence: `${count(arrived, "payment", "payments")} arrived in your bank and ${count(onTheWay, "is", "are")} on the way, all matching`,
  };
}

export const ITEM_WORD: Record<ItemState, string> = {
  ok: "Matches",
  not_in_app: "Not in the app",
  other_system: "Not from this app",
  not_confirmed: "Not marked paid in the app",
  amount_mismatch: "Amount differs",
};
