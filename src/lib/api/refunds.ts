import { FunctionsFetchError } from "@supabase/supabase-js";
import { friendlyError } from "../errors";
import { supabase } from "../supabase";
import { callRpc, isMissingFunction, NeedsDatabaseUpdateError } from "./rpc";
import { roomLeft, type RefundKind, type RefundRoute, type RefundStatus } from "@/features/refunds/rules";

/**
 * Refunds. A refund is asked for, then a second person approves it (owner or manager, never the person who asked or who
 * took the original payment), then the money goes back: through Paystack (the paystack-refund Edge Function; the webhook
 * marks it done) or, for bank transfers, Finance pays from the bank and records it. The server decides everything that
 * matters; the browser sends ids and a request id so a double tap records once.
 * If the database script is not applied yet, every call here says "Refunds are not switched on yet".
 */

export const REFUNDS_NOT_SWITCHED_ON_MESSAGE = "Refunds are not switched on yet. The owner needs to turn them on first.";

export class RefundsNotSwitchedOnError extends Error {
  constructor() {
    super(REFUNDS_NOT_SWITCHED_ON_MESSAGE);
    this.name = "RefundsNotSwitchedOnError";
  }
}

/** The table or a function is missing (script not applied). */
export const refundsNotSwitchedOn = (err: unknown): boolean =>
  err instanceof RefundsNotSwitchedOnError || err instanceof NeedsDatabaseUpdateError;

const missingTable = (e: { code?: string } | null | undefined) => e?.code === "PGRST205" || e?.code === "42P01" || isMissingFunction(e);

export function refundError(err: unknown): string {
  if (refundsNotSwitchedOn(err)) return REFUNDS_NOT_SWITCHED_ON_MESSAGE;
  return friendlyError(err);
}

export interface RefundRow {
  id: string;
  paymentId: string;
  reservationId: string;
  amount: number;
  kind: RefundKind;
  reason: string;
  route: RefundRoute;
  status: RefundStatus;
  requestedBy: string | null;
  requestedByName: string;
  approvedBy: string | null;
  approvedByName: string;
  decidedAt: string | null;
  decisionNote: string;
  bankReference: string;
  failureReason: string;
  createdAt: string;
  completedAt: string | null;
  guest: string;
  unitName: string;
  paymentAmount: number;
  paymentMethod: string;
  paymentReference: string;
  receiptNo: string;
  paymentRecordedBy: string | null;
  payerName: string;
}

type Rec = Record<string, unknown>;
const one = (v: unknown): Rec => (Array.isArray(v) ? ((v[0] as Rec) ?? {}) : ((v as Rec) ?? {}));
const s = (v: unknown): string => (typeof v === "string" ? v : "");
const sn = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const methodWord = (m: unknown) => {
  const k = s(m).toLowerCase();
  return k === "bank_transfer" ? "Bank Transfer" : k === "momo" ? "MoMo" : k === "cash" ? "Cash" : "Card";
};

export function mapRefund(r: Rec, names: Record<string, string> = {}): RefundRow {
  const pay = one(r["payment"]);
  const res = one(r["reservation"]);
  const approvedBy = sn(r["approved_by"]);
  return {
    id: s(r["id"]),
    paymentId: s(r["payment_id"]),
    reservationId: s(r["reservation_id"]),
    amount: Number(r["amount"] ?? 0),
    kind: r["kind"] as RefundKind,
    reason: s(r["reason"]),
    route: r["route"] === "bank" ? "bank" : "paystack",
    status: r["status"] as RefundStatus,
    requestedBy: sn(r["requested_by"]),
    requestedByName: s(r["requested_by_name"]) || "The system",
    approvedBy,
    approvedByName: approvedBy ? (names[approvedBy] ?? "") : "",
    decidedAt: sn(r["decided_at"]),
    decisionNote: s(r["decision_note"]),
    bankReference: s(r["bank_reference"]),
    failureReason: s(r["failure_reason"]),
    createdAt: s(r["created_at"]),
    completedAt: sn(r["completed_at"]),
    guest: s(one(res["guest"])["full_name"]) || "A guest",
    unitName: s(one(res["unit"])["name"]) || "a room",
    paymentAmount: Number(pay["amount"] ?? 0),
    paymentMethod: methodWord(pay["method"]),
    paymentReference: s(pay["reference"]),
    receiptNo: s(pay["receipt_no"]),
    paymentRecordedBy: sn(pay["recorded_by"]),
    payerName: s(pay["payer_name"]),
  };
}

const SELECT =
  "*, payment:payments(amount, method, reference, receipt_no, recorded_by, payer_name), reservation:reservations(id, guest:guests(full_name), unit:units(name))";

/** All refunds this person may see, newest first. Throws RefundsNotSwitchedOnError when the table is not there yet. */
export async function getRefunds(): Promise<RefundRow[]> {
  const { data, error } = await supabase.from("refunds").select(SELECT).order("created_at", { ascending: false }).limit(500);
  if (error) {
    if (missingTable(error)) throw new RefundsNotSwitchedOnError();
    throw error;
  }
  const names: Record<string, string> = {};
  const { data: staff } = await supabase.from("staff").select("id, full_name");
  for (const x of (staff ?? []) as Rec[]) names[s(x["id"])] = s(x["full_name"]);
  return ((data ?? []) as Rec[]).map((r) => mapRefund(r, names));
}

export interface Refundable {
  paymentId: string;
  amount: number;
  /** What the payment still has room for. */
  left: number;
  method: string;
}

export async function refundableFor(paymentId: string, amount: number, method: string): Promise<Refundable> {
  const { data, error } = await supabase.from("refunds").select("amount, status").eq("payment_id", paymentId);
  if (error && !missingTable(error)) throw error;
  const others = ((error ? [] : (data ?? [])) as Rec[]).map((r) => ({ amount: Number(r["amount"] ?? 0), status: r["status"] as RefundStatus }));
  return { paymentId, amount, left: roomLeft(amount, others), method };
}

/** The booking's first received payment (the deposit, for an advance booking) and how much of it can still go back. */
export async function getRefundableForBooking(reservationId: string): Promise<Refundable | null> {
  const { data, error } = await supabase
    .from("payments")
    .select("id, amount, method, status, created_at, folio:folios!inner(reservation_id)")
    .eq("folio.reservation_id", reservationId)
    .eq("status", "confirmed")
    .order("created_at", { ascending: true })
    .limit(1);
  if (error) throw error;
  const p = ((data ?? []) as Rec[])[0];
  if (!p) return null;
  return refundableFor(s(p["id"]), Number(p["amount"] ?? 0), methodWord(p["method"]));
}

/** Refunds on one booking (the deposit panel shows where the deposit refund stands). Empty when refunds are not switched on. */
export async function getBookingRefunds(reservationId: string): Promise<RefundRow[]> {
  const { data, error } = await supabase.from("refunds").select(SELECT).eq("reservation_id", reservationId).order("created_at", { ascending: false });
  if (error) {
    if (missingTable(error)) return [];
    throw error;
  }
  return ((data ?? []) as Rec[]).map((r) => mapRefund(r));
}

export interface RequestInput {
  paymentId: string;
  amount: number;
  kind: RefundKind;
  reason: string;
  requestId: string;
}

export async function requestRefund(input: RequestInput): Promise<{ refundId: string; changed: boolean }> {
  try {
    const r = await callRpc<{ refund_id?: string; changed?: boolean }>("request_refund", {
      p_payment_id: input.paymentId,
      p_amount: input.amount,
      p_kind: input.kind,
      p_reason: input.reason.trim(),
      p_request_id: input.requestId,
    });
    return { refundId: String(r.refund_id ?? ""), changed: r.changed !== false };
  } catch (e) {
    if (e instanceof NeedsDatabaseUpdateError) throw new RefundsNotSwitchedOnError();
    throw e;
  }
}

export async function decideRefund(refundId: string, approve: boolean, note?: string): Promise<{ status: string; changed: boolean }> {
  try {
    const r = await callRpc<{ status?: string; changed?: boolean }>("decide_refund", {
      p_refund_id: refundId,
      p_approve: approve,
      p_note: note?.trim() || null,
    });
    return { status: String(r.status ?? ""), changed: r.changed !== false };
  } catch (e) {
    if (e instanceof NeedsDatabaseUpdateError) throw new RefundsNotSwitchedOnError();
    throw e;
  }
}

export async function recordBankRefundPaid(refundId: string, bankReference: string): Promise<{ changed: boolean }> {
  try {
    const r = await callRpc<{ changed?: boolean }>("record_bank_refund_paid", { p_refund_id: refundId, p_bank_reference: bankReference.trim() });
    return { changed: r.changed !== false };
  } catch (e) {
    if (e instanceof NeedsDatabaseUpdateError) throw new RefundsNotSwitchedOnError();
    throw e;
  }
}

const PAYSTACK_REFUND_OFF = "Paystack refunds are not switched on yet, so nothing was sent.";

/** Sends an approved Paystack refund through the paystack-refund Edge Function. "Done" comes later, from the webhook. */
export async function sendRefundThroughPaystack(refundId: string): Promise<{ status: string }> {
  const { data, error } = await supabase.functions.invoke("paystack-refund", { body: { refundId } });
  if (error) {
    let parsed: { error?: string; code?: string } = {};
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      try {
        parsed = (await ctx.clone().json()) as typeof parsed;
      } catch {
        /* not JSON */
      }
      if (parsed.code === "paystack_not_configured" || parsed.code === "database_not_updated") throw new Error(PAYSTACK_REFUND_OFF);
      if (parsed.error) throw new Error(parsed.error);
    } else if (error instanceof FunctionsFetchError) {
      if (typeof navigator !== "undefined" && navigator.onLine === false) throw error;
      throw new Error(PAYSTACK_REFUND_OFF);
    }
    throw error;
  }
  return { status: String((data as { status?: string } | null)?.status ?? "sent") };
}
