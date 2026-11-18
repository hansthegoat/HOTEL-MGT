// Supabase Edge Function: paystack-webhook
// Paystack calls this when a payment succeeds or fails. There is no staff session here, so it is deployed
// WITHOUT jwt verification; the proof that the call is really from Paystack is the x-paystack-signature header
// (HMAC-SHA512 of the raw body with the secret key).
//
// Flow
//   1. Check the signature against the RAW body. Wrong or missing: 401, nothing else happens.
//   2. charge.success: do not trust the body. Ask Paystack again (GET /transaction/verify/:reference). Only if
//      Paystack says "success" do we call paystack_mark_paid (service role) with the amount and currency Paystack
//      reports. The database checks they match what we asked for, to the pesewa.
//   3. A failed or abandoned payment: verified the same way, then paystack_mark_failed.
//   3b. refund.processed / refund.failed (names UNVERIFIED, from memory): same idea. Signature first, then ask Paystack
//      (GET /refund/:id), then refund_mark_completed or refund_mark_failed. Other refund events are ignored.
//   4. Answer 200 once the event is handled or safely ignored. If Paystack or the database could not be reached we
//      answer 500 so Paystack tries again later; repeats are harmless (the database ignores a payment already paid).
//
// The secret key is read from the PAYSTACK_SECRET_KEY secret and is never logged or returned.
//
// Deploy (done by the main session, only after the owner says so):
//   supabase functions deploy paystack-webhook --project-ref splpjwumqtfwsvdlgauo --no-verify-jwt

import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { verifyPaystackSignature } from "./signature.ts";

const text = (status: number, body: string) => new Response(body, { status, headers: { "Content-Type": "text/plain" } });
const REF_PREFIX = "MCI-PS-";

interface VerifyData {
  id?: number | string;
  status?: string;
  reference?: string;
  amount?: number;
  currency?: string;
  channel?: string;
  gateway_response?: string;
}

interface RefundData {
  id?: number | string;
  status?: string;
  amount?: number;
  currency?: string;
  transaction_reference?: string;
  refund_reference?: string;
}

/**
 * Refund events (the signature was already checked). The body only says WHICH refund; what happened is confirmed with
 * Paystack first. UNVERIFIED (from memory): the event names refund.processed / refund.failed, the field names in the body
 * (id, transaction_reference, amount) and the GET /refund/:id answer. Check them against Paystack's refund docs and one
 * real test refund before relying on this.
 */
async function handleRefund(kind: string, raw: string, secret: string): Promise<Response> {
  const done = kind === "refund.processed";
  const failed = kind === "refund.failed";
  if (!done && !failed) return text(200, "ignored");
  let data: RefundData | undefined;
  try {
    data = (JSON.parse(raw) as { data?: RefundData }).data;
  } catch {
    return text(200, "ignored");
  }
  const paystackId = data?.id == null ? "" : String(data.id);
  const txRef = String(data?.transaction_reference ?? "");
  if (!paystackId && !txRef.startsWith(REF_PREFIX)) return text(200, "ignored");

  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });
    // Never trust the body alone: ask Paystack what the refund really is.
    const res = await fetch(`https://api.paystack.co/refund/${encodeURIComponent(paystackId || String(data?.refund_reference ?? ""))}`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    if (!res.ok) return text(500, "Could not verify");
    const verified = (await res.json()) as { status?: boolean; data?: RefundData };
    const v = verified.data;
    if (!verified.status || !v) return text(500, "Could not verify");

    const { data: refundId, error: lookupError } = await admin.rpc("refund_lookup", {
      p_paystack_refund_id: v.id == null ? paystackId : String(v.id),
      p_transaction_reference: String(v.transaction_reference ?? txRef),
      p_amount_pesewas: v.amount ?? null,
    });
    if (lookupError) {
      console.error("refund_lookup failed", lookupError.code);
      return text(500, "Try again");
    }
    // Not one of our refunds (another system on the same Paystack account): nothing to do.
    if (!refundId) return text(200, "unknown refund");

    if (done && v.status === "processed") {
      const { data: result, error } = await admin.rpc("refund_mark_completed", {
        p_refund_id: refundId,
        p_amount_pesewas: v.amount ?? null,
      });
      if (error) {
        console.error("mark_completed failed", error.code);
        return text(500, "Try again");
      }
      if (result && result.ok === false) console.error("mark_completed refused", refundId, result.reason);
      return text(200, "ok");
    }
    if (failed && v.status === "failed") {
      const { error } = await admin.rpc("refund_mark_failed", { p_refund_id: refundId, p_reason: "Paystack could not send the refund" });
      if (error) {
        console.error("mark_failed failed", error.code);
        return text(500, "Try again");
      }
      return text(200, "ok");
    }
    // Paystack's own answer disagrees with the event (still pending, say): nothing to do yet.
    return text(200, "pending");
  } catch (e) {
    console.error("refund webhook error", e instanceof Error ? e.name : "unknown");
    return text(500, "Try again");
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return text(405, "Use POST");

  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!secret) return text(503, "Not set up");

  // Read the body ONCE as text: the signature is over these exact bytes.
  const raw = await req.text();
  const ok = await verifyPaystackSignature(raw, req.headers.get("x-paystack-signature"), secret);
  if (!ok) return text(401, "Bad signature");

  let event: { event?: string; data?: { reference?: string } };
  try {
    event = JSON.parse(raw);
  } catch {
    return text(200, "ignored");
  }
  const kindEarly = String(event.event ?? "");
  if (kindEarly.startsWith("refund.")) return await handleRefund(kindEarly, raw, secret);

  const reference = String(event.data?.reference ?? "");
  // Not one of ours (another system on the same Paystack account): nothing to do.
  if (!reference.startsWith(REF_PREFIX)) return text(200, "ignored");

  const kind = String(event.event ?? "");
  const wanted = kind === "charge.success" || kind === "charge.failed" || kind === "transaction.failed" || kind.endsWith(".failed");
  if (!wanted) return text(200, "ignored");

  try {
    // Never trust the body alone: ask Paystack what really happened.
    const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    if (!res.ok) return text(500, "Could not verify");
    const verified = (await res.json()) as { status?: boolean; data?: VerifyData };
    const data = verified.data;
    if (!verified.status || !data || data.reference !== reference) return text(500, "Could not verify");

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });

    if (data.status === "success") {
      const { data: result, error } = await admin.rpc("paystack_mark_paid", {
        p_reference: reference,
        p_amount_pesewas: data.amount ?? 0,
        p_currency: data.currency ?? "",
        p_paystack_id: data.id == null ? null : String(data.id),
        p_channel: data.channel ?? null,
      });
      if (error) {
        // Unknown reference is final (nothing to retry); anything else may be temporary.
        if (error.code === "P0002") return text(200, "unknown reference");
        console.error("mark_paid failed", error.code);
        return text(500, "Try again");
      }
      if (result && result.ok === false) console.error("mark_paid refused", reference, result.reason);
      return text(200, "ok");
    }

    if (data.status === "failed" || data.status === "abandoned" || data.status === "reversed") {
      const { error } = await admin.rpc("paystack_mark_failed", {
        p_reference: reference,
        p_reason: data.gateway_response || "The payment did not go through",
      });
      if (error && error.code !== "P0002") {
        console.error("mark_failed failed", error.code);
        return text(500, "Try again");
      }
      return text(200, "ok");
    }

    // Still pending on Paystack's side: nothing to do yet.
    return text(200, "pending");
  } catch (e) {
    console.error("webhook error", e instanceof Error ? e.name : "unknown");
    return text(500, "Try again");
  }
});
