import { supabase } from "../supabase";
import type { Method } from "../finance";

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
      fee: 0, // Mocked for now
      before: p.amount, // Mocked: assumed balance was equal to amount before payment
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
      
      // Mocked events for the timeline UI
      events: [
        { label: "Initiated", at: p.created_at, status: "done" },
        { label: "Redirected to gateway", at: p.created_at, status: "done" },
        { label: "Webhook received", at: p.created_at, status: isConfirmed ? "done" : "pending" },
        { label: "Amount matched", at: p.created_at, status: isConfirmed ? "done" : "pending" },
        { label: "Posted to folio", at: p.created_at, status: isConfirmed ? "done" : "pending" },
      ]
    };
  });
}

export async function confirmPayment(paymentId: string, folioId: string, amount: number) {
  // 1. Update payment status
  const { error: payError } = await supabase
    .from("payments")
    .update({ status: "confirmed" })
    .eq("id", paymentId);

  if (payError) throw payError;

  // 2. Reduce folio balance
  const { data: folio } = await supabase.from("folios").select("balance").eq("id", folioId).single();
  const newBalance = Math.max(0, (folio?.balance || 0) - amount);

  const { error: folioError } = await supabase
    .from("folios")
    .update({ 
      balance: newBalance,
      status: newBalance === 0 ? "settled" : "open"
    })
    .eq("id", folioId);

  if (folioError) throw folioError;

  // 3. Update the reservation's balance to match the folio
  const { data: folioData } = await supabase.from("folios").select("reservation_id").eq("id", folioId).single();
  if (folioData) {
    await supabase.from("reservations").update({ balance: newBalance }).eq("id", folioData.reservation_id);
  }
}