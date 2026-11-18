/**
 * Refund rules, mirrored from docs/database/phase3_refunds.sql so the screen can say WHY a button is off.
 * The database enforces every one of these again; nothing here grants anything.
 */
import type { Role } from "@/lib/operations";

/** A refund ABOVE this needs the owner. Mirrors refund_owner_limit() in the SQL (a default the owner has not confirmed). */
export const REFUND_OWNER_LIMIT = 1000;

export type RefundKind = "deposit" | "overpayment" | "goodwill" | "other";
export type RefundStatus = "requested" | "approved" | "rejected" | "sent" | "failed" | "completed";
export type RefundRoute = "paystack" | "bank";

export const KIND_WORDS: Record<RefundKind, string> = {
  deposit: "Deposit (cancelled in time)",
  overpayment: "Paid too much",
  goodwill: "Goodwill",
  other: "Something else",
};

/** Money counts against a payment once it is approved; a request or a rejection does not. */
export const COUNTS_AGAINST_PAYMENT: readonly RefundStatus[] = ["approved", "sent", "completed"];

const pesewas = (n: number) => Math.round(n * 100);

export function roomLeft(paymentAmount: number, others: readonly { amount: number; status: RefundStatus }[]): number {
  const used = others.filter((r) => COUNTS_AGAINST_PAYMENT.includes(r.status)).reduce((s, r) => s + pesewas(r.amount), 0);
  return Math.max(pesewas(paymentAmount) - used, 0) / 100;
}

export type RequestCheck = { ok: true; value: number } | { ok: false; message: string };

/** Is the typed amount a refund we can ask for? `left` is what the payment still has room for, in cedis. */
export function checkRefundAmount(text: string, left: number): RequestCheck {
  const t = text.trim();
  if (!t) return { ok: false, message: "Type the amount to give back." };
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return { ok: false, message: "Use numbers only, for example 150 or 150.50." };
  const p = pesewas(Number(t));
  if (!(p > 0)) return { ok: false, message: "The amount must be more than zero." };
  if (p > pesewas(left)) return { ok: false, message: `That is more than can still be refunded on this payment (GH₵ ${left.toLocaleString("en-GH")}).` };
  return { ok: true, value: p / 100 };
}

export function checkRefundReason(text: string): { ok: true; value: string } | { ok: false; message: string } {
  const t = text.trim();
  if (t.length < 3) return { ok: false, message: "Say why the money is going back." };
  if (t.length > 300) return { ok: false, message: "That reason is too long (300 characters at most)." };
  return { ok: true, value: t };
}

const has = (roles: readonly Role[], ...wanted: Role[]) => roles.some((r) => wanted.includes(r));

/** Reception may ask for deposit refunds only; owner, manager and finance may ask for any kind. */
export function kindsAllowed(roles: readonly Role[]): RefundKind[] {
  if (has(roles, "Owner", "Manager", "Finance/Admin")) return ["deposit", "overpayment", "goodwill", "other"];
  if (has(roles, "Reception")) return ["deposit"];
  return [];
}

export interface DecidableRefund {
  status: RefundStatus;
  amount: number;
  requestedBy: string | null;
  paymentRecordedBy: string | null;
}

/** Empty string when this person may decide; otherwise the plain reason they may not. */
export function whyCannotDecide(r: DecidableRefund, viewer: { id: string; roles: readonly Role[] }, action: "approve" | "reject"): string {
  if (r.status !== "requested") return "This refund has already been decided.";
  if (!has(viewer.roles, "Owner", "Manager")) return "Only the owner or a manager can approve or reject a refund.";
  if (r.requestedBy && r.requestedBy === viewer.id) return "You asked for this refund, so someone else has to decide it.";
  if (r.paymentRecordedBy && r.paymentRecordedBy === viewer.id) return "You took this payment, so someone else has to decide its refund.";
  if (action === "approve" && pesewas(r.amount) > pesewas(REFUND_OWNER_LIMIT) && !has(viewer.roles, "Owner")) {
    return `Refunds over GH₵ ${REFUND_OWNER_LIMIT.toLocaleString("en-GH")} need the owner to approve.`;
  }
  return "";
}

/** Who may send an approved Paystack refund: the owner or a manager. */
export const canSend = (roles: readonly Role[]) => has(roles, "Owner", "Manager");

/** Who may record that a bank refund was paid: finance, a manager or the owner, but never the approver. */
export function whyCannotRecordBank(approvedBy: string | null, viewer: { id: string; roles: readonly Role[] }): string {
  if (!has(viewer.roles, "Owner", "Manager", "Finance/Admin")) return "Only finance, a manager or the owner can record a bank refund.";
  if (approvedBy && approvedBy === viewer.id) return "You approved this refund, so someone else has to pay it and record it.";
  return "";
}

export type RefundGroup = "waiting" | "approved" | "sent" | "done" | "rejected";
export const GROUPS: { id: RefundGroup; label: string; empty: string }[] = [
  { id: "waiting", label: "Waiting for approval", empty: "No refunds are waiting for approval." },
  { id: "approved", label: "Approved, to send", empty: "No approved refunds are waiting to be paid out." },
  { id: "sent", label: "Sent", empty: "No refunds are on their way." },
  { id: "done", label: "Done", empty: "No refunds have been completed yet." },
  { id: "rejected", label: "Turned down", empty: "No refunds have been turned down." },
];

/** Failed refunds sit with the approved ones: they need someone to try again. */
export function groupOf(status: RefundStatus): RefundGroup {
  switch (status) {
    case "requested":
      return "waiting";
    case "approved":
    case "failed":
      return "approved";
    case "sent":
      return "sent";
    case "completed":
      return "done";
    case "rejected":
      return "rejected";
  }
}

export const STATUS_WORDS: Record<RefundStatus, string> = {
  requested: "Waiting for approval",
  approved: "Approved",
  rejected: "Turned down",
  sent: "Sent, on its way",
  failed: "Did not go through",
  completed: "Done",
};

const firstName = (n: string) => n.trim().split(/\s+/)[0] || n;
const where = (method: string) => (method === "MoMo" ? "MoMo" : method === "Card" ? "card" : "bank account");

/** The sentence read back before an approval or a send: amount, who it goes to, how, and who asked. */
export function readBack(r: { amount: number; guest: string; paymentMethod: string; requestedByName: string }, formatted: string): string {
  return `Refund ${formatted} to ${r.guest}'s ${where(r.paymentMethod)}? Asked for by ${firstName(r.requestedByName)}.`;
}
