import { addDays, format, parseISO } from "date-fns";
import type { OperationalUnit } from "@/lib/operations";

export const MAX_NIGHTS = 30;
export const PHONE_EXAMPLE = "024 123 4567";

export type PhoneCheck = { ok: true; value: string } | { ok: false; message: string };

/**
 * Ghana numbers: "024 123 4567", "0241234567", "+233 24 123 4567" and "233241234567" all become +233241234567.
 * An empty phone is fine (it is optional): the caller decides whether to ask.
 */
export function normalisePhone(raw: string): PhoneCheck {
  const bad = { ok: false, message: `Check the phone number. For example ${PHONE_EXAMPLE} or +233 24 123 4567.` } as const;
  const digits = raw.replace(/[\s().-]/g, "");
  if (!/^\+?\d+$/.test(digits)) return bad;
  let national: string;
  if (digits.startsWith("+233")) national = digits.slice(4);
  else if (digits.startsWith("233")) national = digits.slice(3);
  else if (digits.startsWith("0")) national = digits.slice(1);
  else return bad;
  // Nine digits after the 0 / country code, and no mobile number starts with 0 or 1
  if (!/^[2-9]\d{8}$/.test(national)) return bad;
  return { ok: true, value: `+233${national}` };
}

/** The last nine digits, which are the same however the number was typed or stored. */
export const phoneKey = (raw: string | null | undefined) => (raw ?? "").replace(/\D/g, "").slice(-9);

export const iso = (d: Date) => format(d, "yyyy-MM-dd");

/** The check-out date for a stay of `nights` starting on `from`. */
export const leaveDate = (from: Date, nights: number) => addDays(from, nights);

/** "Thu 19 Nov" */
export const leaveLabel = (isoDate: string) => format(parseISO(isoDate), "EEE d MMM");

export const clampNights = (n: number) => Math.min(MAX_NIGHTS, Math.max(1, Math.round(n) || 1));

export const roomWords = (room: string) => (/^room\b/i.test(room) ? room : `Room ${room}`);
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

interface BookingLike {
  unitId: string;
  status: string;
  checkIn: string;
  checkOut: string;
}

/** A unit plus its nightly rate (from the units table; null or missing means not set). */
export type WalkInUnit = OperationalUnit & { rate?: number | null };

export interface WalkInRooms {
  ready: WalkInUnit[];
  /** Being cleaned or waiting for a check: not for sale yet. */
  soon: WalkInUnit[];
}

const live = (status: string) => !/^(cancelled|canceled|no[ _]show|checked[ _]out)$/i.test(status.trim());

/** Rooms that are ready AND have nobody booked for tonight; rooms being cleaned are "ready soon". */
export function pickWalkInRooms(units: readonly WalkInUnit[], reservations: readonly BookingLike[], todayIso: string): WalkInRooms {
  const takenTonight = new Set(
    reservations.filter((r) => live(r.status) && r.checkIn <= todayIso && r.checkOut > todayIso).map((r) => r.unitId),
  );
  const free = units.filter((u) => !takenTonight.has(u.id));
  return {
    ready: free.filter((u) => u.status === "Ready"),
    soon: free.filter((u) => u.status === "Cleaning" || u.status === "Cleaned"),
  };
}

export type WalkInOutcome =
  | { ok: true; reservationId: string }
  | { ok: false; stage: "book"; error: unknown }
  | { ok: false; stage: "checkin"; reservationId: string; error: unknown };

/**
 * Books, then checks in. When the booking already exists (a retry after check-in failed) it is NOT
 * created again. `onBooked` fires as soon as the booking exists so the caller can remember its id.
 */
export async function bookThenCheckIn(d: {
  existingReservationId: string | undefined;
  create: () => Promise<{ reservation_id: string }>;
  checkIn: (reservationId: string) => Promise<unknown>;
  onBooked?: (reservationId: string) => void;
}): Promise<WalkInOutcome> {
  let id = d.existingReservationId;
  if (!id) {
    try {
      id = (await d.create()).reservation_id;
    } catch (error) {
      return { ok: false, stage: "book", error };
    }
    d.onBooked?.(id);
  }
  try {
    await d.checkIn(id);
  } catch (error) {
    return { ok: false, stage: "checkin", reservationId: id, error };
  }
  return { ok: true, reservationId: id };
}

/** The booking error for a room that was taken while the desk was typing. */
export const isRoomTaken = (err: unknown) => {
  const e = err as { code?: unknown; message?: unknown } | null;
  return e?.code === "HMS03" || (typeof e?.message === "string" && /already booked/i.test(e.message));
};
