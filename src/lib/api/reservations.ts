import { supabase } from "../supabase";
import { callRpc, isMissingFunction, NeedsDatabaseUpdateError } from "./rpc";
import { format, parseISO } from "date-fns";
import { readDeposit, type DepositStatus } from "@/features/bookings/deposit";
import type { CheckInId } from "@/features/guest-id/id-rules";

function depositFields(row: Record<string, unknown>): { depositStatus?: DepositStatus; depositDue?: number | null; depositDueBy?: string | null } {
  const d = readDeposit(row);
  return { depositStatus: d.status, depositDue: d.due, depositDueBy: d.dueBy };
}

export async function getReservations() {
  const { data, error } = await supabase
    .from("reservations")
    .select(`
      *,
      guest:guests(full_name, phone, email),
      unit:units(name, type)
    `)
    .order("check_in", { ascending: true });

  if (error) throw error;

  // Map the Supabase format to the UI format
  return (data || []).map(r => {
    // Convert "checked_in" to "Checked In"
    const displayStatus = r.status.split("_").map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
    
    return {
      id: r.id,
      guestId: (r.guest_id as string | undefined) ?? "",
      guest: r.guest?.full_name || "Unknown Guest",
      guestPhone: r.guest?.phone || "",
      unitId: r.unit_id,
      unitName: r.unit?.name || "Unknown Unit",
      unitType: r.unit?.type || "",
      checkIn: r.check_in,
      checkOut: r.check_out,
      status: displayStatus,
      balance: r.balance,
      // Deposit columns arrive with phase3_deposits.sql; until then they are missing and mean "no deposit".
      ...depositFields(r),
      // The UI expects an arrivalTime string. We'll format the check-in date.
      arrivalTime: "15:00", 
      departureTime: "11:00",
    };
  });
}

export interface FrontDeskResult {
  reservation_id: string;
  status: string;
  /** false when the reservation was already in the target state (safe repeat). */
  changed: boolean;
  task_created?: boolean;
  outstanding_balance?: number;
}

/** Set when the database is older than phase4_guest_id.sql: the guest was checked in but the ID was not saved. */
export interface CheckInResult extends FrontDeskResult {
  idNotSaved?: boolean;
}

/**
 * Atomic server-side check-in: validates status, marks the unit occupied, ensures a folio and (after
 * phase4_guest_id.sql) records the lead guest's ID in the guest register. Without `id` only the
 * reservation id is sent (the old call). If the database has not been updated yet, a call with an ID
 * falls back to the old one so the desk is never blocked, and says the ID was not saved.
 */
export async function checkInReservation(id: string, guestId?: CheckInId): Promise<CheckInResult> {
  if (!guestId) {
    const { data, error } = await supabase.rpc("check_in_reservation", { p_reservation_id: id });
    if (error) throw error;
    return data as FrontDeskResult;
  }
  const args =
    guestId.kind === "new"
      ? {
          p_id_type: guestId.type,
          p_id_number: guestId.number,
          p_nationality: guestId.nationality,
          p_phone: guestId.phone || null,
          p_address: guestId.address || null,
          p_no_id_reason: null,
        }
      : guestId.kind === "on_file"
        ? { p_id_type: null, p_id_number: null, p_nationality: null, p_phone: guestId.phone || null, p_address: null, p_no_id_reason: null }
        : { p_id_type: null, p_id_number: null, p_nationality: null, p_phone: null, p_address: null, p_no_id_reason: guestId.reason };
  const { data, error } = await supabase.rpc("check_in_reservation", { p_reservation_id: id, ...args });
  if (!error) return data as CheckInResult;
  if (isMissingFunction(error)) {
    const old = await supabase.rpc("check_in_reservation", { p_reservation_id: id });
    if (old.error) throw old.error;
    return { ...(old.data as FrontDeskResult), idNotSaved: true };
  }
  throw error;
}

export const balanceReasons = [
  { value: "pay_later", label: "Pay later / invoice", hint: "Company account or agreed later payment" },
  { value: "transfer_pending", label: "Transfer pending", hint: "Bank transfer or MoMo not yet cleared" },
  { value: "disputed", label: "Disputed", hint: "Guest is contesting a charge" },
  { value: "other", label: "Other", hint: "Explain in the note" },
] as const;
export type BalanceReason = (typeof balanceReasons)[number]["value"];

/** Thrown when checkout needs a reason because the guest still owes money. */
export class BalanceReasonRequiredError extends Error {
  constructor(readonly owed: number) {
    super("A reason is required to check out with an outstanding balance.");
    this.name = "BalanceReasonRequiredError";
  }
}

/**
 * Atomic server-side checkout: marks the unit dirty and creates one checkout cleaning task.
 * If the folios still owe money the server requires a reason; without one this throws
 * BalanceReasonRequiredError carrying the authoritative amount owed.
 */
export async function checkoutReservation(
  reservationId: string,
  balance?: { reason: BalanceReason; note?: string },
): Promise<FrontDeskResult> {
  const { data, error } = await supabase.rpc("checkout_reservation", {
    p_reservation_id: reservationId,
    p_balance_reason: balance?.reason ?? null,
    p_balance_note: balance?.note ?? null,
  });
  if (error) {
    if (error.code === "HMS01") throw new BalanceReasonRequiredError(Number(error.hint) || 0);
    throw error;
  }
  return data as FrontDeskResult;
}

export async function getReservation(id: string) {
  const { data, error } = await supabase
    .from("reservations")
    .select(`
      *,
      guest:guests(full_name, phone, email),
      unit:units(name, type)
    `)
    .eq("id", id)
    .single();

  if (error) throw error;

  // Map it exactly like getReservations does
  const displayStatus = data.status.split("_").map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

  return {
    id: data.id,
    guestId: (data.guest_id as string | undefined) ?? "",
    guest: data.guest?.full_name || "Unknown Guest",
    guestPhone: data.guest?.phone || "",
    guestEmail: data.guest?.email || "",
    unitId: data.unit_id,
    unitName: data.unit?.name || "Unknown Unit",
    unitType: data.unit?.type || "",
    checkIn: data.check_in,
    checkOut: data.check_out,
    status: displayStatus,
    balance: data.balance,
    ...depositFields(data),
    arrivalTime: "15:00",
    departureTime: "11:00",
  };
}

/** The unit is already booked for those dates (HMS03 from create/change functions). */
export const DOUBLE_BOOKED_CODE = "HMS03";

export interface CreateReservationInput {
  /** Client-generated id; reusing it (double tap, retry) returns the first booking. */
  requestId: string;
  unitId: string;
  checkIn: string;
  checkOut: string;
  guestId?: string;
  guestName?: string;
  guestPhone?: string;
  guestEmail?: string;
}

export interface CreateReservationResult {
  reservation_id: string;
  guest_id: string;
  folio_id: string | null;
  changed: boolean;
  /** After phase3_deposits.sql: "waiting" for an advance booking, "not_needed" for a same-day one. */
  deposit_status?: string;
  deposit_due?: number | null;
  deposit_due_by?: string | null;
}

function bookingError(error: { code?: string; message?: string }) {
  return error.code === DOUBLE_BOOKED_CODE ? Object.assign(new Error("This unit is already booked for those dates."), { code: "P0001" }) : error;
}

/**
 * Creates a booking through ONE database function: role check, date check, no double booking,
 * guest + reservation + empty folio. It posts NO room charges (the night audit charges nightly).
 */
export async function createReservation(input: CreateReservationInput): Promise<CreateReservationResult> {
  const { data, error } = await supabase.rpc("create_reservation", {
    p_request_id: input.requestId,
    p_unit_id: input.unitId,
    p_check_in: input.checkIn,
    p_check_out: input.checkOut,
    p_guest_id: input.guestId ?? null,
    p_guest_name: input.guestName ?? null,
    p_guest_phone: input.guestPhone ?? null,
    p_guest_email: input.guestEmail ?? null,
  });
  if (!error) return data as CreateReservationResult;
  if (isMissingFunction(error)) throw new NeedsDatabaseUpdateError("create_reservation");
  throw bookingError(error);
}

export interface BookingActionResult {
  reservation_id: string;
  status?: string;
  changed: boolean;
  /** Money still on the folio; finance must review it when cancelling. */
  folio_balance?: number;
  /** After phase3_deposits.sql: where the deposit stands after this action. */
  deposit_status?: string;
}

/** Cancel a booking that has not arrived (confirmed, or waiting for its deposit). Records the reason and who did it. */
export async function cancelReservation(id: string, reason: string): Promise<BookingActionResult> {
  return callRpc<BookingActionResult>("cancel_reservation", { p_reservation_id: id, p_reason: reason });
}

/** Mark a confirmed booking as a no-show (on or after the arrival date). Records reason and who. */
export async function markNoShow(id: string, reason: string): Promise<BookingActionResult> {
  return callRpc<BookingActionResult>("mark_no_show", { p_reservation_id: id, p_reason: reason });
}

/** Change dates and/or room. The database re-checks availability and records the reason. */
export async function changeReservation(
  id: string,
  change: { unitId: string; checkIn: string; checkOut: string; reason: string },
): Promise<BookingActionResult> {
  try {
    return await callRpc<BookingActionResult>("change_reservation", {
      p_reservation_id: id,
      p_unit_id: change.unitId,
      p_check_in: change.checkIn,
      p_check_out: change.checkOut,
      p_reason: change.reason,
    });
  } catch (e) {
    throw bookingError(e as { code?: string });
  }
}

export interface BookingMoney {
  /** Room and other charges posted so far (nightly, so this grows during the stay). */
  charged: number;
  /** Confirmed payments only. */
  paid: number;
  /** What the guest still owes: the folio balance(s). */
  balance: number;
}

/** Charges, confirmed payments and balance across the booking's folio(s). Read only. */
export async function getBookingMoney(reservationId: string): Promise<BookingMoney> {
  const { data, error } = await supabase
    .from("folios")
    .select("balance, charges(amount), payments(amount, status)")
    .eq("reservation_id", reservationId);
  if (error) throw error;
  const sum = (xs: { amount: number | string }[] | null | undefined) => (xs ?? []).reduce((s, x) => s + Number(x.amount), 0);
  let charged = 0;
  let paid = 0;
  let balance = 0;
  for (const f of (data ?? []) as unknown as {
    balance: number | string;
    charges: { amount: number }[] | null;
    payments: { amount: number; status: string }[] | null;
  }[]) {
    charged += sum(f.charges);
    paid += sum((f.payments ?? []).filter((p) => p.status === "confirmed"));
    balance += Number(f.balance);
  }
  return { charged, paid, balance };
}

export interface BookingEvent {
  id: number;
  event: "created" | "cancelled" | "no_show" | "changed" | "deposit_paid" | "hold_released" | "deposit_refund_due";
  reason: string;
  by: string;
  at: string;
}

/** What happened to a booking, newest first (booked, changed, cancelled, no-show). */
export async function getBookingEvents(reservationId: string): Promise<BookingEvent[]> {
  const { data, error } = await supabase
    .from("reservation_events")
    .select("id, event, reason, actor_name, at")
    .eq("reservation_id", reservationId)
    .order("at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((e) => ({
    id: Number(e.id),
    event: e.event as BookingEvent["event"],
    reason: e.reason ?? "",
    by: e.actor_name ?? "",
    at: e.at as string,
  }));
}
