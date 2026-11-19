import { differenceInCalendarDays, isValid, parseISO } from "date-fns";

export type RangeCheck = { ok: true; from: string; to: string } | { ok: false; message: string };

/** The register's date range: both dates, in order, at most a year (the server says the same). */
export function registerRange(from: string, to: string): RangeCheck {
  const a = parseISO(from);
  const b = parseISO(to);
  if (!from || !to || !isValid(a) || !isValid(b)) return { ok: false, message: "Pick a start date and an end date." };
  if (b < a) return { ok: false, message: "The end date is before the start date." };
  if (differenceInCalendarDays(b, a) > 366) return { ok: false, message: "Pick at most one year at a time." };
  return { ok: true, from, to };
}
