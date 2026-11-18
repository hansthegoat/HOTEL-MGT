// Supabase Edge Function: paystack-refund
// Sends an APPROVED refund back to the guest through Paystack. The Paystack SECRET key lives only in this function's
// secrets (PAYSTACK_SECRET_KEY) and never reaches the browser.
//
// Flow
//   1. The caller's own session calls refund_begin_send. The database decides: only the owner or a manager, only an approved
//      Paystack refund, only once (a claim blocks a second tap for 10 minutes). It hands back the amount in pesewas and
//      the original Paystack transaction.
//   2. We call Paystack POST /refund { transaction, amount, currency, customer_note, merchant_note }.
//   3. Accepted: refund_mark_sent (service role) with Paystack's refund id. The refund is now "Sent".
//      Rejected by Paystack: the claim is released (refund_send_rejected) so staff can try again; nothing was sent.
//   4. The money is only marked DONE (and the bill and deposit updated) later, by paystack-webhook, when Paystack says the
//      refund was processed.
//
// Request (JSON): { refundId }
// UNVERIFIED against Paystack's live API (written from memory): the POST /refund body field names and the shape of the
// answer (data.id, data.status). Check them against https://paystack.com/docs/api/refund/ before the first real refund.
//
// Deploy (done by the main session, only after the owner says so):
//   supabase functions deploy paystack-refund --project-ref splpjwumqtfwsvdlgauo --no-verify-jwt

import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (status: number, message: string, code?: string) => json(status, { error: message, code });

function env(name: string) {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing ${name}`);
  return v;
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
  const refundId = String(body.refundId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(refundId)) return fail(400, "Unknown refund");

  try {
    // 1. The database checks who you are and that the refund is approved. AS THE CALLER.
    const { data: begun, error: beginError } = await userClient.rpc("refund_begin_send", { p_refund_id: refundId });
    if (beginError) {
      if (beginError.code === "PGRST202" || beginError.code === "42883") {
        return fail(503, "Refunds are not switched on yet.", "database_not_updated");
      }
      const status = beginError.code === "42501" ? 403 : 400;
      return fail(
        status,
        beginError.code === "P0001" || beginError.code === "P0002" ? beginError.message : "You are not allowed to send this refund.",
        "send_refused",
      );
    }
    const b = begun as {
      refund_id: string;
      already: boolean;
      status: string;
      amount_pesewas?: number;
      currency?: string;
      transaction?: string;
    };
    if (b.already) return json(200, { refundId, status: b.status, repeat: true });

    // 2. Ask Paystack to refund. Paystack takes the original transaction (its id or reference) and an amount in pesewas.
    let res: Response;
    try {
      res = await fetch("https://api.paystack.co/refund", {
        method: "POST",
        headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          transaction: b.transaction,
          amount: b.amount_pesewas,
          currency: b.currency ?? "GHS",
          customer_note: "Refund from Megalos Charis Inn",
          merchant_note: `Refund ${refundId}`,
        }),
      });
    } catch {
      // Could not reach Paystack: we cannot know it was not received. The claim stays for 10 minutes so nobody
      // double-sends; the webhook still finishes it if Paystack did get it.
      return fail(502, "Could not reach Paystack. Wait a few minutes and check before trying again.", "paystack_unreachable");
    }
    let out: { status?: boolean; message?: string; data?: { id?: number | string; status?: string } } = {};
    try {
      out = await res.json();
    } catch {
      /* not JSON */
    }

    if (!res.ok || out.status === false) {
      await admin.rpc("refund_send_rejected", { p_refund_id: refundId, p_reason: out.message ?? "Paystack would not take the refund" });
      return fail(502, out.message ?? "Paystack would not take the refund.", "paystack_refused");
    }

    // 3. Accepted: note it. "Done" waits for the webhook.
    const { error: sentError } = await admin.rpc("refund_mark_sent", {
      p_refund_id: refundId,
      p_paystack_refund_id: out.data?.id == null ? null : String(out.data.id),
    });
    if (sentError) console.error("mark_sent failed", sentError.code);
    return json(200, { refundId, status: "sent" });
  } catch (e) {
    console.error("paystack-refund error", e instanceof Error ? e.name : "unknown");
    return fail(500, "Something went wrong. Check the refund before trying again.");
  }
});
