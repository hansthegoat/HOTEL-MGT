// Supabase Edge Function: paystack-init
// Starts a MoMo or card payment for staff. The Paystack SECRET key lives only in this function's secrets
// (PAYSTACK_SECRET_KEY) and never reaches the browser.
//
// The caller's own session is used to call paystack_start_payment, so the database decides who may take a payment, how
// much, and refuses double taps. Only then do we talk to Paystack:
//   - MoMo   : POST /charge with the guest's phone and network. Paystack sends the approval prompt to the phone.
//   - Card, or a deposit link: POST /transaction/initialize, which returns a payment page link (authorization_url).
// Nothing here marks anything paid. Only the webhook function can do that, after Paystack confirms it.
//
// Actions (JSON body):
//   { action: "start", reservationId, amount, method: "momo"|"card", purpose: "bill"|"deposit", requestId, phone?, network? }
//   { action: "otp", reference, otp }       submit the code the guest received, when Paystack asks for one
//
// Deploy (done by the main session, only after the owner says so):
//   supabase functions deploy paystack-init --project-ref splpjwumqtfwsvdlgauo --no-verify-jwt
// (--no-verify-jwt because this function checks the session itself, for clear messages, like staff-admin.)

import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (status: number, message: string, code?: string) => json(status, { error: message, code });

const PROVIDERS: Record<string, string> = { mtn: "mtn", telecel: "vod", airteltigo: "atl" };

/** Ghana numbers as Paystack wants them: 10 digits starting with 0. Returns null when it cannot be one. */
function ghanaPhone(raw: unknown): string | null {
  let d = String(raw ?? "").replace(/[^\d]/g, "");
  if (d.startsWith("233")) d = d.slice(3);
  if (d.length === 9) d = "0" + d;
  return /^0\d{9}$/.test(d) ? d : null;
}

function env(name: string) {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing ${name}`);
  return v;
}

async function paystack(secret: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`https://api.paystack.co${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
  });
  let body: { status?: boolean; message?: string; data?: Record<string, unknown> } = {};
  try {
    body = await res.json();
  } catch {
    /* not JSON */
  }
  return { ok: res.ok && body.status !== false, status: res.status, body };
}

/**
 * Paystack's top-level message is often generic ("Charge attempted"); the real reason
 * ("Declined. Please use the test mobile money number…") sits in data.gateway_response or data.message.
 */
const GENERIC = /^(charge attempted|transaction failed|error)\.?$/i;
function paystackReason(body: { message?: string; data?: Record<string, unknown> }, fallback: string): string {
  for (const v of [body.data?.gateway_response, body.data?.message, body.message]) {
    if (typeof v === "string" && v.trim() && !GENERIC.test(v.trim())) return v.trim().slice(0, 300);
  }
  return fallback;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail(405, "Use POST");

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return fail(401, "Sign in first");

  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!secret) return fail(503, "Paystack is not switched on yet.", "paystack_not_configured");

  const url = env("SUPABASE_URL");
  const userClient = createClient(url, env("SUPABASE_ANON_KEY"), {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const admin = createClient(url, env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

  const { data: caller, error: callerError } = await userClient.auth.getUser();
  if (callerError || !caller.user) return fail(401, "Your session has expired. Sign in again.");

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail(400, "Invalid request");
  }
  const action = String(body.action ?? "start");

  try {
    // ── Submit the code a guest was sent (some networks ask for one) ──────────────────────────
    if (action === "otp") {
      const reference = String(body.reference ?? "");
      const otp = String(body.otp ?? "").trim();
      if (!/^MCI-PS-[A-Z0-9]+$/.test(reference) || !otp) return fail(400, "Enter the code the guest received.");
      // Staff can only read payments they are allowed to see; this also proves the payment is real.
      const { data: row } = await userClient.from("payments").select("id,status").eq("reference", reference).maybeSingle();
      if (!row) return fail(404, "That payment could not be found.");
      if (row.status !== "pending") return json(200, { reference, status: row.status === "confirmed" ? "success" : "failed" });
      const r = await paystack(secret, "/charge/submit_otp", { method: "POST", body: JSON.stringify({ otp, reference }) });
      if (!r.ok) return fail(400, paystackReason(r.body, "That code was not accepted. Check it and try again."), "otp_rejected");
      return json(200, { reference, status: String(r.body.data?.status ?? "pending"), displayText: r.body.data?.display_text ?? null });
    }

    if (action !== "start") return fail(400, "Unknown action");

    const method = String(body.method ?? "");
    const purpose = String(body.purpose ?? "bill");
    if (method !== "momo" && method !== "card") return fail(400, "Choose MoMo or card.");

    let phone: string | null = null;
    let provider: string | undefined;
    if (method === "momo") {
      phone = ghanaPhone(body.phone);
      if (!phone) return fail(400, "Enter the guest's MoMo number, for example 024 123 4567.", "bad_phone");
      provider = PROVIDERS[String(body.network ?? "")];
      if (!provider) return fail(400, "Choose the guest's network: MTN, Telecel or AirtelTigo.", "bad_network");
    }

    // 1. The database checks the caller's role and the amount, and records the pending payment. AS THE CALLER.
    const { data: started, error: startError } = await userClient.rpc("paystack_start_payment", {
      p_reservation_id: String(body.reservationId ?? ""),
      p_amount: Number(body.amount),
      p_method: method,
      p_purpose: purpose,
      p_request_id: String(body.requestId ?? ""),
    });
    if (startError) {
      if (startError.code === "PGRST202" || startError.code === "42883") {
        return fail(503, "Paystack is not switched on yet.", "database_not_updated");
      }
      const status = startError.code === "42501" ? 403 : 400;
      return fail(status, startError.code === "P0001" || startError.code === "P0002" ? startError.message : "You are not allowed to take this payment.", "start_refused");
    }

    const s = started as {
      payment_id: string; reference: string; receipt_no: string; amount: number; amount_pesewas: number; status: string;
      reservation_id: string; guest_name: string; guest_email: string | null; changed: boolean;
    };
    const out = { paymentId: s.payment_id, reference: s.reference, receiptNo: s.receipt_no, amount: s.amount };

    // A repeat of an earlier tap: do not charge again. Say where it stands.
    if (!s.changed) return json(200, { ...out, status: s.status === "confirmed" ? "success" : s.status, repeat: true });

    // Paystack needs an email address. If the guest has none we use a made-up one at the inn's domain: nothing is ever
    // sent to it, and it keeps the guest's real details out of Paystack when we do not have them.
    const email = s.guest_email && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.guest_email)
      ? s.guest_email
      : `guest-${s.reservation_id.slice(0, 8)}@megaloscharisinn.com`;
    const metadata = { reservation_id: s.reservation_id, purpose, receipt_no: s.receipt_no };

    // 2. Ask Paystack. If it will not take the request, the pending payment is closed as failed (service role).
    const failIt = async (reason: string) => {
      await admin.rpc("paystack_mark_failed", { p_reference: s.reference, p_reason: reason });
    };

    if (method === "momo") {
      const r = await paystack(secret, "/charge", {
        method: "POST",
        body: JSON.stringify({
          email, amount: s.amount_pesewas, currency: "GHS", reference: s.reference,
          mobile_money: { phone, provider }, metadata,
        }),
      });
      if (!r.ok) {
        const reason = paystackReason(r.body, "Paystack would not start the payment. Check the number and network.");
        console.error("paystack-init momo refused", s.reference, r.status, reason);
        await failIt(reason);
        return fail(502, reason, "paystack_refused");
      }
      const status = String(r.body.data?.status ?? "pending");
      if (status === "failed") {
        await failIt(String(r.body.data?.gateway_response ?? "The payment did not go through"));
        return json(200, { ...out, status: "failed", displayText: r.body.data?.gateway_response ?? null });
      }
      return json(200, { ...out, status, displayText: r.body.data?.display_text ?? null });
    }

    // Card, or a deposit link: a payment page the guest opens on their own phone
    const init: Record<string, unknown> = {
      email, amount: s.amount_pesewas, currency: "GHS", reference: s.reference,
      channels: ["card", "mobile_money"], metadata,
    };
    const callback = Deno.env.get("PAYSTACK_CALLBACK_URL");
    if (callback) init.callback_url = callback;
    const r = await paystack(secret, "/transaction/initialize", { method: "POST", body: JSON.stringify(init) });
    const link = r.body.data?.authorization_url;
    if (!r.ok || typeof link !== "string") {
      const reason = paystackReason(r.body, "Paystack would not create the payment link.");
      console.error("paystack-init link refused", s.reference, r.status, reason);
      await failIt(reason);
      return fail(502, reason, "paystack_refused");
    }
    // A deposit link is also emailed to the guest (send-receipt does the sending; phase4_guest_mail.sql). Best effort only:
    // if email is not set up yet, staff still have the QR code and the link on screen.
    if (purpose === "deposit") {
      try {
        const { error: mailError } = await admin.rpc("guest_mail_queue_deposit_link", { p_payment_id: s.payment_id, p_link: link });
        if (mailError && mailError.code !== "PGRST202" && mailError.code !== "42883") console.error("deposit link email not queued", mailError.code);
      } catch {
        console.error("deposit link email not queued");
      }
    }
    return json(200, { ...out, status: "link", authorizationUrl: link });
  } catch (e) {
    console.error("paystack-init error", e instanceof Error ? e.name : "unknown");
    return fail(500, "Something went wrong. Nothing was charged. Try again.");
  }
});
