import { supabase } from "../supabase";
type Method = "MoMo" | "Card" | "Bank Transfer";

const toMethod = (m: string): Method =>
  m === "bank_transfer" ? "Bank Transfer" : m === "momo" ? "MoMo" : "Card";

export async function getPayments() {
  const { data, error } = await supabase
    .from("payments")
    .select(`
      *,
      folio:folios(
        id, 
        balance,
        reservation:reservations(
          id,
          check_in,
          check_out,
          guest:guests(full_name, phone, email),
          unit:units(name)
        )
      )
    `)
    .order("created_at", { ascending: false });

  if (error) throw error;

  return (data || []).map(p => {
    const res = p.folio?.reservation;
    const guest = res?.guest;
    const isConfirmed = p.status === "confirmed";

    return {
      id: p.id,
      amount: p.amount,
      method: toMethod(p.method),
      status: isConfirmed ? "Confirmed" : "Pending Verification",
      reference: p.reference || "N/A",
      transactionId: p.reference || "N/A",
      at: p.created_at,
      businessDate: p.created_at.split("T")[0],
      idempotencyKey: p.id,
      verified: isConfirmed ? "Verified gateway webhook" : "Awaiting webhook",
      supportsSource: true,
      
      folioId: p.folio?.id,
      balance: p.folio?.balance,
      reservationId: res?.id,
      guest: guest?.full_name || "Unknown Guest",
      guestPhone: guest?.phone || "",
      guestEmail: guest?.email || "",
      unitName: res?.unit?.name || "Unknown Unit",
      
      // Only facts the payment row holds: when it was recorded and whether it is confirmed.
      events: [
        { text: "Payment recorded", at: p.created_at, note: toMethod(p.method) },
        isConfirmed
          ? { text: "Confirmed and added to the bill" }
          : { text: "Waiting to be confirmed", pending: true },
      ] as { text: string; at?: string; note?: string; pending?: boolean }[],
    };
  });
}

export interface ConfirmPaymentResult {
  payment_id: string;
  status: string;
  /** false when the payment had already been confirmed (nothing applied twice). */
  changed: boolean;
  folio_balance: number | null;
}

/**
 * Atomic server-side confirmation: marks the payment confirmed and updates the folio and
 * reservation balances exactly once. Owner, Manager and Finance/Admin only.
 */
export async function confirmPayment(paymentId: string): Promise<ConfirmPaymentResult> {
  const { data, error } = await supabase.rpc("confirm_payment", { p_payment_id: paymentId });
  if (error) throw error;
  return data as ConfirmPaymentResult;
}
