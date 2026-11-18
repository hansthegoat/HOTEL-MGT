import { differenceInCalendarDays, parseISO } from "date-fns";
import type { OwingRow } from "@/lib/api/outstanding";
import { CHECKOUT_REASONS } from "@/features/attention/build";

export interface OwingLine extends OwingRow {
  /** When the money became owed: the check-in day for guests still here, the checkout for guests who left. */
  since: string;
  days: number;
  /** The checkout reason in plain words, when one was recorded. */
  why: string | null;
}

/** Oldest debt first; for the same day, the bigger amount first. */
export function owingLines(rows: OwingRow[], now: Date = new Date()): OwingLine[] {
  return rows
    .filter((r) => r.owed > 0)
    .map((r) => {
      const since = r.status === "checked_out" ? (r.checkedOutAt ?? parseISO(r.checkOut).toISOString()) : parseISO(r.checkIn).toISOString();
      const why = r.reason === "other" ? (r.note ?? "other reason") : (r.reason ? (CHECKOUT_REASONS[r.reason] ?? r.reason) : null);
      return { ...r, since, days: Math.max(differenceInCalendarDays(now, new Date(since)), 0), why };
    })
    .sort((a, b) => a.since.localeCompare(b.since) || b.owed - a.owed);
}

export const daysWord = (n: number) => (n === 0 ? "since today" : n === 1 ? "1 day" : `${n} days`);

/** A number a phone can dial: digits and a leading plus only. */
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
