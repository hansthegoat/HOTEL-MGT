import { format, parseISO } from "date-fns";
import { formatCedis } from "@/lib/utils";

/**
 * Deposits (owner rule, 2026-11-18). An advance booking pays its first night through a Paystack link and is held
 * 24 hours waiting for it. Cancelled 48 hours or more before arrival: refunded. Later, or a no-show: kept.
 * The database decides all of this (phase3_deposits.sql); these helpers only word it for people.
 */

export type DepositStatus = "not_needed" | "waiting" | "paid" | "released" | "refund_due" | "refunded" | "kept";

export interface DepositInfo {
  status: DepositStatus;
  /** First night, in cedis. Null when no deposit is owed. */
  due: number | null;
  /** ISO time the hold ends. */
  dueBy: string | null;
}

export const REFUND_NOTICE_HOURS = 48;
const HOUR = 3_600_000;

/** Accra is UTC+0 all year (no daylight saving), so the start of an arrival date is that date at 00:00 UTC. */
const ACCRA_OFFSET_HOURS = 0;

const DEPOSIT_STATUSES: readonly string[] = ["not_needed", "waiting", "paid", "released", "refund_due", "refunded", "kept"];

/** Reads the three columns defensively: before the database script runs they are missing and mean "no deposit". */
export function readDeposit(row: Record<string, unknown>): DepositInfo {
  const s = row["deposit_status"];
  const status = typeof s === "string" && DEPOSIT_STATUSES.includes(s) ? (s as DepositStatus) : "not_needed";
  const due = row["deposit_due"] == null ? null : Number(row["deposit_due"]);
  const by = row["deposit_due_by"];
  return { status, due: due !== null && Number.isFinite(due) ? due : null, dueBy: typeof by === "string" ? by : null };
}

/** The start of the arrival date in Accra, as a moment in time. */
export function arrivalStart(checkIn: string): number {
  const [y, m, d] = checkIn.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d) - ACCRA_OFFSET_HOURS * HOUR;
}

/** Cancelled 48 hours or more before arrival: "refund". Later: "kept". Mirrors cancel_reservation in the database. */
export function refundRule(checkIn: string, at: Date): "refund" | "kept" {
  return arrivalStart(checkIn) - at.getTime() >= REFUND_NOTICE_HOURS * HOUR ? "refund" : "kept";
}

/** An advance booking arrives after today (Accra date). Walk-ins and same-day bookings owe no deposit. */
export function isAdvanceBooking(checkIn: string, now: Date): boolean {
  return checkIn > new Date(now.getTime() + ACCRA_OFFSET_HOURS * HOUR).toISOString().slice(0, 10);
}

/** "Thu 14:00" */
export const deadlineWord = (iso: string) => format(parseISO(iso), "EEE HH:mm");

/** A plain "time left" phrase for the hold. */
export function timeLeft(dueBy: string, now: Date): string {
  const ms = parseISO(dueBy).getTime() - now.getTime();
  if (ms <= 0) return "The deadline has passed. The room will be released shortly.";
  const mins = Math.ceil(ms / 60_000);
  if (mins < 60) return `Less than an hour left (${mins} ${mins === 1 ? "minute" : "minutes"}).`;
  const hours = Math.round(mins / 60);
  return `About ${hours} ${hours === 1 ? "hour" : "hours"} left.`;
}

export type DepositTone = "wait" | "good" | "bad" | "quiet";

export interface DepositLine {
  tone: DepositTone;
  /** e.g. "Waiting for deposit" */
  label: string;
  /** e.g. "GH₵ 480 by Thu 14:00" */
  detail: string | null;
  /** label and detail on one line: "Waiting for deposit · GH₵ 480 by Thu 14:00" */
  text: string;
}

/** The one line that says where a booking's deposit stands. Null when no deposit is involved. */
export function depositLine(d: DepositInfo): DepositLine | null {
  const money = d.due != null ? formatCedis(d.due) : null;
  const make = (tone: DepositTone, label: string, detail: string | null): DepositLine => ({
    tone,
    label,
    detail,
    text: detail ? `${label} · ${detail}` : label,
  });
  switch (d.status) {
    case "waiting":
      return make("wait", "Waiting for deposit", money ? `${money}${d.dueBy ? ` by ${deadlineWord(d.dueBy)}` : ""}` : null);
    case "paid":
      return make("good", "Deposit paid", money);
    case "refund_due":
      return make("bad", "Deposit to refund", money);
    case "refunded":
      return make("quiet", "Deposit refunded", money);
    case "kept":
      return make("quiet", "Deposit kept", money);
    case "released":
      return make("quiet", "Hold released — no deposit", null);
    default:
      return null;
  }
}

/** What cancelling or a no-show does to the deposit, said before the person confirms. Null when nothing is at stake. */
export function depositOutcomeNote(kind: "cancel" | "no_show", d: DepositInfo, checkIn: string, now: Date): string | null {
  if (d.status === "waiting") return kind === "cancel" ? "No deposit was paid yet, so there is nothing to refund." : null;
  if (d.status !== "paid") return null;
  const money = d.due != null ? formatCedis(d.due) : "The deposit";
  if (kind === "no_show") return `${money} deposit is kept because the guest did not arrive.`;
  return refundRule(checkIn, now) === "refund"
    ? `${money} deposit will be marked to refund (48 hours or more before arrival). A second person approves the refund.`
    : `${money} deposit is kept (less than 48 hours before arrival).`;
}
