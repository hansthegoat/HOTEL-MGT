import { supabase } from "../supabase";
import { format, parseISO } from "date-fns";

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
      guest: r.guest?.full_name || "Unknown Guest",
      guestPhone: r.guest?.phone || "",
      unitId: r.unit_id,
      unitName: r.unit?.name || "Unknown Unit",
      unitType: r.unit?.type || "",
      checkIn: r.check_in,
      checkOut: r.check_out,
      status: displayStatus,
      balance: r.balance,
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

/** Atomic server-side check-in: validates status, marks the unit occupied, ensures a folio. */
export async function checkInReservation(id: string): Promise<FrontDeskResult> {
  const { data, error } = await supabase.rpc("check_in_reservation", { p_reservation_id: id });
  if (error) throw error;
  return data as FrontDeskResult;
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
    arrivalTime: "15:00",
    departureTime: "11:00",
  };
}

export async function updateReservation(id: string, updates: { balance?: number }) {
  const { data, error } = await supabase
    .from("reservations")
    .update({ 
      ...(updates.balance !== undefined && { balance: updates.balance }) 
    })
    .eq("id", id)
    .select()
    .single();
    
  if (error) throw error;
  return data;
}