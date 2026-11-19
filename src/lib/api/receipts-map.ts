import { format, isSameDay, parseISO } from "date-fns";
import { maskEmail, sendableEmail } from "../../../edge-functions/send-receipt/core.ts";

/**
 * Plain words for guest emails and receipts. The email rules (what counts as a real address, how it is masked) are the
 * SAME code the send-receipt Edge Function uses, so the screen and the sender never disagree.
 */
export { maskEmail, sendableEmail };

export type MailKind = "receipt" | "refund_receipt" | "booking_confirmation" | "deposit_request" | "pre_arrival";
export type MailStatus = "queued" | "sending" | "sent" | "failed" | "no_email" | "skipped";

export interface GuestMessage {
  id: string;
  kind: MailKind;
  status: MailStatus;
  toEmail: string;
  lastError: string;
  attempts: number;
  sentAt: string;
  createdAt: string;
  updatedAt: string;
  /** Empty when the system sent it on its own. */
  requestedByName: string;
}

export const NO_EMAIL_LINE = "No email on file — add one to send";

export const KIND_WORDS: Record<MailKind, string> = {
  receipt: "Receipt",
  refund_receipt: "Refund receipt",
  booking_confirmation: "Booking confirmation",
  deposit_request: "Deposit payment link",
  pre_arrival: "Reminder the day before arrival",
};

const STATUSES: MailStatus[] = ["queued", "sending", "sent", "failed", "no_email", "skipped"];
const KINDS = Object.keys(KIND_WORDS) as MailKind[];

/** One row from guest_messages, defensive about types. */
export function toGuestMessage(row: Record<string, unknown>): GuestMessage {
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  const status = STATUSES.includes(row["status"] as MailStatus) ? (row["status"] as MailStatus) : "queued";
  const kind = KINDS.includes(row["kind"] as MailKind) ? (row["kind"] as MailKind) : "receipt";
  return {
    id: s(row["id"]),
    kind,
    status,
    toEmail: s(row["to_email"]),
    lastError: s(row["last_error"]),
    attempts: Number(row["attempts"] ?? 0) || 0,
    sentAt: s(row["sent_at"]),
    createdAt: s(row["created_at"]),
    updatedAt: s(row["updated_at"]),
    requestedByName: s(row["requested_by_name"]),
  };
}

/** The newest message of a kind (list may be in any order). */
export function latestOf(messages: readonly GuestMessage[], kind?: MailKind): GuestMessage | undefined {
  return messages
    .filter((m) => !kind || m.kind === kind)
    .reduce<GuestMessage | undefined>((best, m) => (!best || m.createdAt > best.createdAt ? m : best), undefined);
}

/** "14:32" today, "18 Nov at 14:32" another day. */
export function whenWords(iso: string, now: Date = new Date()): string {
  if (!iso) return "";
  const d = parseISO(iso);
  if (Number.isNaN(d.getTime())) return "";
  return isSameDay(d, now) ? format(d, "HH:mm") : `${format(d, "d MMM")} at ${format(d, "HH:mm")}`;
}

export type MailTone = "good" | "wait" | "bad" | "quiet";

export interface MailLine {
  tone: MailTone;
  text: string;
  /** Still in progress: worth watching for a little while. */
  busy: boolean;
}

/** The one line staff read about an email: "Emailed to a…@gmail.com at 14:32". */
export function mailStatusLine(m: GuestMessage | undefined, now: Date = new Date()): MailLine {
  if (!m) return { tone: "quiet", text: "Not emailed yet", busy: false };
  const to = m.toEmail ? maskEmail(m.toEmail) : "";
  switch (m.status) {
    case "sent":
      return { tone: "good", text: `Emailed to ${to || "the guest"} at ${whenWords(m.sentAt || m.updatedAt, now)}`, busy: false };
    case "queued":
    case "sending":
      return { tone: "wait", text: "Sending the email…", busy: true };
    case "no_email":
      return { tone: "wait", text: NO_EMAIL_LINE, busy: false };
    case "skipped":
      return { tone: "quiet", text: m.lastError || "Not sent", busy: false };
    case "failed": {
      const why = m.lastError ? ` ${m.lastError.replace(/\.?$/, ".")}` : "";
      const auto = !m.requestedByName && m.attempts < 4 ? " It will try again by itself." : "";
      return { tone: "bad", text: `Could not send${to ? ` to ${to}` : ""}.${why}${auto}`, busy: false };
    }
  }
}

/** The button's words: "Email to guest" the first time, "Send again" after any try. */
export const sendWords = (m: GuestMessage | undefined) => (m && m.status !== "skipped" ? "Send again" : "Email to guest");

/** Checks an address typed at the desk. Returns the cleaned address, or the reason it cannot be used. */
export function checkTypedEmail(raw: string): { ok: true; email: string } | { ok: false; reason: string } {
  const e = raw.trim();
  if (!e) return { ok: false, reason: "Type the guest's email address." };
  const good = sendableEmail(e);
  if (!good) return { ok: false, reason: "That does not look like an email address. Check it, for example ama@gmail.com." };
  return { ok: true, email: good };
}
