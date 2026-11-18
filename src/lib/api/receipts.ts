import { FunctionsFetchError } from "@supabase/supabase-js";
import { supabase } from "../supabase";
import { friendlyError } from "../errors";
import { toGuestMessage, type GuestMessage, type MailKind } from "./receipts-map";

/**
 * Receipts (PDF) and guest emails. Everything that sends or makes a PDF goes through the send-receipt Edge Function;
 * the browser only READS guest_messages / receipt_documents (row-level security: owner, manager, reception, finance)
 * and, for reception, changes a guest's email through the guests table (policy "Front office updates guests").
 * Nothing here touches a payment.
 */

export const RECEIPTS_NOT_ON_MESSAGE = "Receipts and guest emails are not switched on yet. The owner needs to finish setting them up.";

export class ReceiptsNotOnError extends Error {
  constructor() {
    super(RECEIPTS_NOT_ON_MESSAGE);
    this.name = "ReceiptsNotOnError";
  }
}

/** Table or function not there yet (the SQL script is not applied). */
const missing = (code: unknown) => code === "42P01" || code === "PGRST205" || code === "PGRST202" || code === "42883";

export interface ReceiptMail {
  /** The stored PDF, once made. */
  receiptNo: string;
  hasPdf: boolean;
  guestId: string;
  guestName: string;
  guestEmail: string;
  messages: GuestMessage[];
}

const MESSAGE_COLUMNS = "id, kind, status, to_email, last_error, attempts, sent_at, created_at, updated_at, requested_by_name";

async function messagesWhere(column: "payment_id" | "refund_id" | "reservation_id", id: string, kind?: MailKind): Promise<GuestMessage[]> {
  let q = supabase.from("guest_messages").select(MESSAGE_COLUMNS).eq(column, id);
  if (kind) q = q.eq("kind", kind);
  const { data, error } = await q.order("created_at", { ascending: false }).limit(20);
  if (error) {
    if (missing(error.code)) throw new ReceiptsNotOnError();
    throw error;
  }
  return (data ?? []).map((r) => toGuestMessage(r as Record<string, unknown>));
}

interface GuestJoin {
  receipt_no?: string | null;
  folio?: { reservation?: { guest?: { id?: string; full_name?: string; email?: string | null } | null } | null } | null;
}

/** Receipt state for one payment: PDF made yet, and every email of it. */
export async function getPaymentReceipt(paymentId: string): Promise<ReceiptMail> {
  const [pay, doc, messages] = await Promise.all([
    supabase.from("payments").select("receipt_no, folio:folios(reservation:reservations(guest:guests(id, full_name, email)))").eq("id", paymentId).maybeSingle(),
    supabase.from("receipt_documents").select("id, receipt_no").eq("payment_id", paymentId).eq("kind", "receipt").maybeSingle(),
    messagesWhere("payment_id", paymentId, "receipt"),
  ]);
  if (pay.error) throw pay.error;
  if (doc.error) {
    if (missing(doc.error.code)) throw new ReceiptsNotOnError();
    throw doc.error;
  }
  const row = (pay.data ?? {}) as GuestJoin;
  const guest = row.folio?.reservation?.guest ?? null;
  return {
    receiptNo: String(doc.data?.receipt_no ?? row.receipt_no ?? ""),
    hasPdf: Boolean(doc.data),
    guestId: String(guest?.id ?? ""),
    guestName: String(guest?.full_name ?? ""),
    guestEmail: String(guest?.email ?? ""),
    messages,
  };
}

/** Refund receipt state for one refund. */
export async function getRefundReceipt(refundId: string): Promise<ReceiptMail> {
  const [ref, doc, messages] = await Promise.all([
    supabase.from("refunds").select("reservation:reservations(guest:guests(id, full_name, email))").eq("id", refundId).maybeSingle(),
    supabase.from("receipt_documents").select("id, receipt_no").eq("refund_id", refundId).eq("kind", "refund_receipt").maybeSingle(),
    messagesWhere("refund_id", refundId, "refund_receipt"),
  ]);
  if (ref.error) throw ref.error;
  if (doc.error) {
    if (missing(doc.error.code)) throw new ReceiptsNotOnError();
    throw doc.error;
  }
  const guest = (ref.data as { reservation?: { guest?: { id?: string; full_name?: string; email?: string | null } | null } | null } | null)
    ?.reservation?.guest;
  return {
    receiptNo: String(doc.data?.receipt_no ?? ""),
    hasPdf: Boolean(doc.data),
    guestId: String(guest?.id ?? ""),
    guestName: String(guest?.full_name ?? ""),
    guestEmail: String(guest?.email ?? ""),
    messages,
  };
}

/** Every email to the guest about this booking (confirmation, deposit link, reminder, receipts), newest first. */
export const getBookingMessages = (reservationId: string) => messagesWhere("reservation_id", reservationId);

export interface BookingReceiptRow {
  paymentId: string;
  receiptNo: string;
  amount: number;
  method: string;
  at: string;
}

/** The confirmed payments of a booking: each one has a receipt. */
export async function getBookingReceipts(reservationId: string): Promise<BookingReceiptRow[]> {
  const { data, error } = await supabase
    .from("payments")
    .select("id, receipt_no, amount, method, confirmed_at, created_at, folio:folios!inner(reservation_id)")
    .eq("folio.reservation_id", reservationId)
    .eq("status", "confirmed")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((p) => {
    const r = p as Record<string, unknown>;
    return {
      paymentId: String(r["id"]),
      receiptNo: String(r["receipt_no"] ?? ""),
      amount: Number(r["amount"] ?? 0),
      method: String(r["method"] ?? ""),
      at: String(r["confirmed_at"] ?? r["created_at"] ?? ""),
    };
  });
}

interface FnBody {
  error?: string;
  code?: string;
  url?: string;
  fileName?: string;
  messageId?: string;
  status?: string;
  toEmail?: string | null;
}

async function callFn(body: Record<string, unknown>): Promise<FnBody> {
  const { data, error } = await supabase.functions.invoke("send-receipt", { body });
  if (error) {
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      let parsed: FnBody = {};
      try {
        parsed = (await ctx.clone().json()) as FnBody;
      } catch {
        /* not JSON */
      }
      if (parsed.code === "database_not_updated" || ctx.status === 404) throw new ReceiptsNotOnError();
      throw new Error(parsed.error || friendlyError(error));
    }
    if (error instanceof FunctionsFetchError) {
      if (typeof navigator !== "undefined" && navigator.onLine === false) throw error;
      throw new ReceiptsNotOnError();
    }
    throw error;
  }
  return (data ?? {}) as FnBody;
}

export interface SendResult {
  messageId: string;
  status: string;
  toEmail: string;
}

/** "Email to guest" / "Send again". The server checks who may send it. Never moves money. */
export async function sendGuestEmail(input: { kind: MailKind; paymentId?: string; refundId?: string; reservationId?: string }): Promise<SendResult> {
  const r = await callFn({ action: "send", ...input });
  return { messageId: String(r.messageId ?? ""), status: String(r.status ?? "queued"), toEmail: String(r.toEmail ?? "") };
}

/** A link to the receipt PDF that works for 5 minutes. */
export async function openReceiptPdf(input: { paymentId?: string; refundId?: string }): Promise<{ url: string; fileName: string }> {
  const r = await callFn({ action: "pdf", ...input });
  if (!r.url) throw new Error("Could not open the receipt. Try again.");
  return { url: r.url, fileName: String(r.fileName ?? "receipt.pdf") };
}

/**
 * Reception changes the guest's email (owner, manager and reception may; row-level security checks it and the audit log
 * records it). Only the email column is sent.
 */
export async function updateGuestEmail(guestId: string, email: string): Promise<void> {
  const { data, error } = await supabase.from("guests").update({ email }).eq("id", guestId).select("id");
  if (error) throw error;
  if (!data || data.length === 0) throw new Error("You are not allowed to change the guest's details.");
}

export const isReceiptsNotOn = (err: unknown) => err instanceof ReceiptsNotOnError;
