import { supabase } from "../supabase";
export type PaymentMethod = "Cash" | "MoMo" | "Card" | "Bank Transfer";
type Method = PaymentMethod;

const toMethod = (m: string): Method => {
  const k = String(m ?? "").trim().toLowerCase();
  return k === "bank_transfer" ? "Bank Transfer" : k === "momo" ? "MoMo" : k === "cash" ? "Cash" : "Card";
};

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
      // Present only once phase3_bank_transfer.sql is applied; absent before that.
      recordedBy: (p.recorded_by as string | null | undefined) ?? null,
      receiptNo: (p.receipt_no as string | null | undefined) ?? "",
      payerName: (p.payer_name as string | null | undefined) ?? "",
      paidOn: (p.paid_on as string | null | undefined) ?? "",
      verified: isConfirmed ? "Confirmed" : p.method === "bank_transfer" ? "Waiting for a second person" : "Awaiting Paystack",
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
        { text: p.receipt_no ? `Payment recorded, receipt ${p.receipt_no}` : "Payment recorded", at: p.created_at, note: toMethod(p.method) },
        isConfirmed
          ? { text: "Confirmed and added to the bill" }
          : { text: p.method === "bank_transfer" ? "Waiting for a second person to confirm" : "Waiting to be confirmed", pending: true },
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
