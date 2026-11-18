/**
 * Pure report arithmetic. Every figure comes from rows passed in; nothing is invented.
 * Dates are "yyyy-MM-dd" strings in Africa/Accra (the inn's business calendar).
 */
const TZ = "Africa/Accra";
const DAY = 86_400_000;

export type PeriodId = "today" | "yesterday" | "week" | "month" | "last-month" | "custom";
export interface Period {
  id: PeriodId;
  label: string;
  from: string;
  to: string;
}

const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
/** The calendar date in Accra for an instant (ISO string or Date). */
export function accraDate(at: string | Date): string {
  return fmt.format(typeof at === "string" ? new Date(at) : at);
}
const toUtc = (d: string) => Date.parse(`${d}T00:00:00Z`);
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => fromUtc(toUtc(d) + n * DAY);
/** Inclusive number of days from..to (0 when to is before from). */
export function daysBetween(from: string, to: string): number {
  const n = Math.round((toUtc(to) - toUtc(from)) / DAY) + 1;
  return n > 0 ? n : 0;
}
export const eachDay = (from: string, to: string): string[] =>
  Array.from({ length: daysBetween(from, to) }, (_, i) => addDays(from, i));

/** Weeks start on Monday. Periods never run past today: nothing has happened in the future. */
export function periodFor(id: PeriodId, now: Date = new Date(), custom?: { from: string; to: string }): Period {
  const today = accraDate(now);
  const dow = (new Date(toUtc(today)).getUTCDay() + 6) % 7; // Monday = 0
  const monthStart = `${today.slice(0, 7)}-01`;
  const lastMonthEnd = addDays(monthStart, -1);
  const lastMonthStart = `${lastMonthEnd.slice(0, 7)}-01`;
  switch (id) {
    case "today":
      return { id, label: "Today", from: today, to: today };
    case "yesterday":
      return { id, label: "Yesterday", from: addDays(today, -1), to: addDays(today, -1) };
    case "week":
      return { id, label: "This week", from: addDays(today, -dow), to: today };
    case "month":
      return { id, label: "This month", from: monthStart, to: today };
    case "last-month":
      return { id, label: "Last month", from: lastMonthStart, to: lastMonthEnd };
    default: {
      let from = custom?.from || today;
      let to = custom?.to || from;
      if (to < from) [from, to] = [to, from];
      if (to > today) to = today;
      if (from > to) from = to;
      return { id: "custom", label: "Custom", from, to };
    }
  }
}

/** Instants (UTC) bounding a period in Accra: Accra is UTC+0 all year, so dates map straight across. */
export const periodBounds = (p: Pick<Period, "from" | "to">) => ({
  startIso: `${p.from}T00:00:00.000Z`,
  endIso: `${addDays(p.to, 1)}T00:00:00.000Z`,
});

export const inRange = (d: string, p: Pick<Period, "from" | "to">) => d >= p.from && d <= p.to;
export const pct = (part: number, whole: number): number | null => (whole > 0 ? (part / whole) * 100 : null);
export const safeDiv = (a: number, b: number): number | null => (b > 0 ? a / b : null);

// ---- raw rows ----
export interface PayRow {
  id: string;
  amount: number;
  method: string;
  status: string;
  at: string;
  guest: string;
  reservationId: string | null;
}
export interface ChargeRow {
  amount: number;
  at: string;
}
export interface ResRow {
  id: string;
  guest: string;
  unit: string;
  checkIn: string;
  checkOut: string;
  status: string;
  balance: number;
  createdAt: string;
  cancelledAt: string | null;
  checkedOutAt: string | null;
}
export interface AuditRow {
  businessDate: string;
  status: string;
}

export const METHODS = [
  { id: "momo", label: "MoMo" },
  { id: "card", label: "Card" },
  { id: "bank_transfer", label: "Bank transfer" },
] as const;

export function moneyIn(pays: PayRow[], p: Pick<Period, "from" | "to">) {
  const inP = pays.filter((x) => inRange(accraDate(x.at), p));
  const confirmed = inP.filter((x) => x.status === "confirmed");
  const waiting = inP.filter((x) => x.status !== "confirmed" && x.status !== "failed" && x.status !== "cancelled");
  const sum = (a: PayRow[]) => a.reduce((s, x) => s + (x.amount || 0), 0);
  const byMethod = METHODS.map((m) => {
    const rows = confirmed.filter((x) => x.method === m.id);
    return { ...m, total: sum(rows), count: rows.length };
  });
  const byDay = eachDay(p.from, p.to).map((day) => ({
    day,
    total: sum(confirmed.filter((x) => accraDate(x.at) === day)),
  }));
  return { confirmed, confirmedTotal: sum(confirmed), waitingTotal: sum(waiting), waitingCount: waiting.length, byMethod, byDay };
}

export function roomRevenue(charges: ChargeRow[], p: Pick<Period, "from" | "to">) {
  const rows = charges.filter((c) => inRange(accraDate(c.at), p));
  const revenue = rows.reduce((s, c) => s + (c.amount || 0), 0);
  return { revenue, nights: rows.length, adr: safeDiv(revenue, rows.length) };
}

const STAYED = new Set(["checked_in", "checked_out"]);
/** Nights of a stay inside the period: the stay covers check_in up to, not including, check_out. */
export function nightsInPeriod(r: Pick<ResRow, "checkIn" | "checkOut">, p: Pick<Period, "from" | "to">): number {
  const start = r.checkIn > p.from ? r.checkIn : p.from;
  const endExcl = addDays(p.to, 1) < r.checkOut ? addDays(p.to, 1) : r.checkOut;
  return Math.max(0, daysBetween(start, addDays(endExcl, -1)));
}
export function occupancy(res: ResRow[], activeRooms: number, p: Pick<Period, "from" | "to">) {
  const occupied = res.filter((r) => STAYED.has(r.status)).reduce((s, r) => s + nightsInPeriod(r, p), 0);
  const available = activeRooms * daysBetween(p.from, p.to);
  return { occupied, available, rate: pct(occupied, available) };
}

export function bookings(res: ResRow[], p: Pick<Period, "from" | "to">) {
  const created = res.filter((r) => inRange(accraDate(r.createdAt), p));
  const sameDay = created.filter((r) => accraDate(r.createdAt) === r.checkIn).length;
  const cancelled = res.filter((r) => r.status === "cancelled" && r.cancelledAt && inRange(accraDate(r.cancelledAt), p)).length;
  const noShows = res.filter((r) => r.status === "no_show" && inRange(r.checkIn, p)).length;
  const arrived = res.filter((r) => STAYED.has(r.status) && inRange(r.checkIn, p));
  const totalNights = arrived.reduce((s, r) => s + daysBetween(r.checkIn, addDays(r.checkOut, -1)), 0);
  return {
    created,
    newCount: created.length,
    cancelled,
    noShows,
    sameDay,
    advance: created.length - sameDay,
    avgStay: safeDiv(totalNights, arrived.length),
    arrivedCount: arrived.length,
  };
}

export function stillOwed(res: ResRow[]) {
  const rows = res.filter((r) => r.status === "checked_out" && r.balance > 0).sort((a, b) => b.balance - a.balance);
  return { rows, total: rows.reduce((s, r) => s + r.balance, 0) };
}

/** Today is never counted as missed: its audit runs overnight. */
export function auditDays(audits: AuditRow[], p: Pick<Period, "from" | "to">, today: string) {
  const days = eachDay(p.from, p.to).filter((d) => d < today);
  const closed = new Set(audits.filter((a) => a.status === "closed").map((a) => a.businessDate));
  const notClosed = days.filter((d) => !closed.has(d));
  return { total: days.length, closed: days.length - notClosed.length, notClosed };
}
