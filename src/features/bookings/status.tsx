import { Ban, CalendarCheck2, Clock, LogOut, BedDouble, UserX, type LucideIcon } from "lucide-react";
import { differenceInCalendarDays, isSameDay, parseISO, startOfDay } from "date-fns";
import { cn } from "@/lib/utils";

/** The six things a booking can be, in plain words. Each has its own icon so colour is never the only clue. */
export type BookingKind = "pending" | "booked" | "staying" | "left" | "cancelled" | "no_show";

export const KIND: Record<BookingKind, { word: string; icon: LucideIcon; tone: string }> = {
  booked: { word: "Booked", icon: CalendarCheck2, tone: "bg-[#e3f4ec] text-[var(--verd)]" },
  pending: { word: "Not confirmed", icon: Clock, tone: "bg-[#fbf0dc] text-[var(--ochre-ink)]" },
  staying: { word: "Staying", icon: BedDouble, tone: "bg-[#e7ecfc] text-[var(--guest)]" },
  left: { word: "Checked out", icon: LogOut, tone: "bg-hover text-muted-foreground" },
  cancelled: { word: "Cancelled", icon: Ban, tone: "bg-[#fbe6e6] text-[var(--danger)]" },
  no_show: { word: "No-show", icon: UserX, tone: "bg-[#fbe6e6] text-[var(--danger)]" },
};

/** The API gives "Checked In", "No Show", "Confirmed"... */
export function kindOf(status: string): BookingKind {
  const s = status.toLowerCase().replace(/[\s-]+/g, "_");
  if (s === "checked_in") return "staying";
  if (s === "checked_out") return "left";
  if (s === "cancelled" || s === "canceled") return "cancelled";
  if (s === "no_show") return "no_show";
  if (s === "confirmed") return "booked";
  return "pending";
}

export function BookingTag({ status, size = "md" }: { status: string; size?: "md" | "lg" }) {
  const k = KIND[kindOf(status)];
  const Icon = k.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full font-bold whitespace-nowrap",
        size === "lg" ? "px-3.5 py-1.5 text-[15px]" : "px-2.5 py-1 text-[13px]",
        k.tone,
      )}
    >
      <Icon className={size === "lg" ? "size-4.5" : "size-3.5"} strokeWidth={2.2} aria-hidden />
      {k.word}
    </span>
  );
}

export const nightsBetween = (checkIn: string, checkOut: string) =>
  Math.max(differenceInCalendarDays(parseISO(checkOut), parseISO(checkIn)), 0);

export const nightsWord = (n: number) => `${n} ${n === 1 ? "night" : "nights"}`;

export type BookingFilter = "all" | "today" | "upcoming" | "deposit" | "staying" | "past" | "cancelled";

export const FILTERS: { id: BookingFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "today", label: "Today" },
  { id: "upcoming", label: "Upcoming" },
  { id: "deposit", label: "Waiting for deposit" },
  { id: "staying", label: "Staying" },
  { id: "past", label: "Past" },
  { id: "cancelled", label: "Cancelled" },
];

interface Dated {
  status: string;
  checkIn: string;
  checkOut: string;
  /** From the deposit columns; missing before the database script is applied. */
  depositStatus?: string | undefined;
}

/** A booked guest whose arrival date has gone by without a check-in. */
export function arrivalPassed(r: Dated, today: Date) {
  const k = kindOf(r.status);
  return (k === "booked" || k === "pending") && parseISO(r.checkIn) < startOfDay(today);
}

/**
 * Today = arriving today, leaving today, or booked but the arrival date has passed (needs a decision).
 * Upcoming = booked for a later day. Past = checked out. Cancelled also holds no-shows.
 */
export function matchesFilter(r: Dated, f: BookingFilter, today: Date) {
  const k = kindOf(r.status);
  if (f === "all") return true;
  if (f === "today") {
    if (k === "booked" || k === "pending") return parseISO(r.checkIn) <= startOfDay(today);
    if (k === "staying") return parseISO(r.checkOut) <= startOfDay(today) || isSameDay(parseISO(r.checkOut), today);
    return false;
  }
  if (f === "upcoming") return (k === "booked" || k === "pending") && parseISO(r.checkIn) > startOfDay(today);
  if (f === "deposit") return k === "pending" && r.depositStatus === "waiting";
  if (f === "staying") return k === "staying";
  if (f === "past") return k === "left";
  return k === "cancelled" || k === "no_show";
}

/** Cancel: booked, or waiting for its deposit (the server's cancel_reservation accepts both).
 *  No-show: booked only, and only once the arrival date is here. */
export function canCancel(status: string) {
  const k = kindOf(status);
  return k === "booked" || k === "pending";
}
export function canNoShow(r: Dated, today: Date) {
  return kindOf(r.status) === "booked" && parseISO(r.checkIn) <= startOfDay(today);
}
export const FRONT_OFFICE = ["Owner", "Manager", "Reception"] as const;
