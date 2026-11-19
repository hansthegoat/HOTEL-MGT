// Supabase Edge Function: send-receipt
// Guest emails and PDF receipts. Email only, never WhatsApp. Sending can never block or undo a payment: the money is
// already recorded by the time anything here runs, and every failure is written down and tried again later.
//
// Who calls it
//   - The database (pg_net), after a payment is confirmed, a refund completes, a booking is made, a deposit link is made,
//     or on the schedule. Header x-mail-hook-secret must equal the MAIL_HOOK_SECRET secret.  { action: "process" }
//   - Staff, with their own session (Bearer token):
//       { action: "send", kind, paymentId?, refundId?, reservationId? }  "Email to guest" / "Send again".
//           The database (guest_mail_request) checks who may send what; then the email goes straight away.
//       { action: "pdf", paymentId? | refundId? }  "Download". The database (receipt_open) checks who may see it; the
//           PDF is made if it does not exist yet; the answer is a signed link that works for 5 minutes.
//
// Secrets (names only): RESEND_API_KEY, RECEIPT_FROM (optional, default "Megalos Charis Inn <receipts@mail.megaloscharisinn.com>"),
// RECEIPT_REPLY_TO (optional), MAIL_HOOK_SECRET, PAYSTACK_SECRET_KEY (already set; used only to read how a guest paid,
// e.g. "MTN MoMo ending 3873"). SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
//
// Deploy (done by the main session, only after the owner says so):
//   supabase functions deploy send-receipt --project-ref splpjwumqtfwsvdlgauo --no-verify-jwt
// (--no-verify-jwt: the database calls it with the shared secret, and staff calls are checked here, like paystack-init.)

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.119.0";
import * as PDFLib from "npm:pdf-lib@1.17.1";
import {
  DEFAULT_FROM,
  buildEmail,
  bytesToBase64,
  methodWording,
  pdfFileName,
  receiptData,
  refundReceiptNo,
  sameSecret,
  sendableEmail,
  storagePath,
  type MailContext,
  type MessageKind,
} from "./core.ts";
import { buildReceiptPdf, type PdfLib } from "./pdf.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (status: number, message: string, code?: string) => json(status, { error: message, code });

const BUCKET = "receipts";
const KINDS: MessageKind[] = ["receipt", "refund_receipt", "booking_confirmation", "deposit_request", "pre_arrival"];
const UUID = /^[0-9a-f-]{36}$/i;

function env(name: string) {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing ${name}`);
  return v;
}

const short = (e: unknown, fallback: string) => {
  const m = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  return (m || fallback).slice(0, 280);
};

// ── How the guest paid, from Paystack (UNVERIFIED field names for MoMo: data.authorization.bank / last4 /
//    mobile_money_number; check against one real test payment). Any problem: fall back to plainer words. ────────────
async function paystackMethod(p: NonNullable<MailContext["payment"]>): Promise<string> {
  const plain = methodWording({ method: p.method, channel: p.channel ?? null });
  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!p.via_paystack || !secret || !p.reference) return plain;
  try {
    const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(p.reference)}`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    if (!res.ok) return plain;
    const body = (await res.json()) as {
      data?: { channel?: string; authorization?: { last4?: string; bank?: string; brand?: string; channel?: string; mobile_money_number?: string } };
    };
    const a = body.data?.authorization ?? {};
    return methodWording({
      method: p.method,
      channel: body.data?.channel ?? a.channel ?? p.channel ?? null,
      bank: a.bank ?? null,
      brand: a.brand ?? null,
      last4: a.last4 ?? null,
      mobileNumber: a.mobile_money_number ?? null,
    });
  } catch {
    return plain;
  }
}

interface Doc {
  id: string;
  path: string;
  receiptNo: string;
  methodLabel: string;
  bytes?: Uint8Array;
}

/** The receipt PDF for this payment or refund: the stored one, or a new one made, stored and recorded now. */
async function ensureDocument(admin: SupabaseClient, ctx: MailContext, kind: "receipt" | "refund_receipt", needBytes: boolean): Promise<Doc> {
  if (ctx.document) {
    const doc: Doc = {
      id: ctx.document.id,
      path: ctx.document.storage_path,
      receiptNo: ctx.document.receipt_no ?? "",
      methodLabel: ctx.document.method_label ?? "",
    };
    if (needBytes) {
      const { data, error } = await admin.storage.from(BUCKET).download(doc.path);
      if (error || !data) throw new Error("Could not read the stored receipt");
      doc.bytes = new Uint8Array(await data.arrayBuffer());
    }
    return doc;
  }
  const p = ctx.payment;
  if (!p) throw new Error("No payment for this receipt");
  if (kind === "receipt" && p.status !== "confirmed") throw new Error("The payment is not confirmed");
  if (kind === "refund_receipt" && ctx.refund?.status !== "completed") throw new Error("The refund is not finished");

  const methodLabel = await paystackMethod(p);
  const data = receiptData(ctx, kind, methodLabel);
  const receiptNo = kind === "refund_receipt" ? refundReceiptNo(ctx.refund!.id) : data.receiptNo;
  if (!receiptNo) throw new Error("The payment has no receipt number");
  const bytes = await buildReceiptPdf(PDFLib as unknown as PdfLib, data);
  const path = storagePath(receiptNo, kind === "refund_receipt" ? ctx.refund?.completed_at : p.confirmed_at || p.created_at, ctx.timezone || "Africa/Accra");

  const up = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: "application/pdf", upsert: false });
  // Already there (two runs at once): keep the first one, and use its bytes.
  let finalBytes = bytes;
  if (up.error) {
    const { data: existing, error } = await admin.storage.from(BUCKET).download(path);
    if (error || !existing) throw new Error("Could not store the receipt");
    finalBytes = new Uint8Array(await existing.arrayBuffer());
  }
  const { data: id, error: saveError } = await admin.rpc("receipt_document_save", {
    p_kind: kind,
    p_payment_id: p.id,
    p_refund_id: ctx.refund?.id ?? null,
    p_receipt_no: receiptNo,
    p_storage_path: path,
    p_method_label: methodLabel,
  });
  if (saveError || !id) throw new Error("Could not record the receipt");
  return { id: String(id), path, receiptNo, methodLabel, bytes: finalBytes };
}

async function finish(admin: SupabaseClient, id: string, status: "sent" | "failed" | "no_email" | "skipped", o: {
  to?: string | null; providerId?: string | null; error?: string | null; documentId?: string | null;
} = {}) {
  const { error } = await admin.rpc("guest_mail_finish", {
    p_message_id: id,
    p_status: status,
    p_to_email: o.to ?? null,
    p_provider_id: o.providerId ?? null,
    p_error: o.error ?? null,
    p_document_id: o.documentId ?? null,
  });
  if (error) console.error("guest_mail_finish failed", error.code);
}

interface Outcome {
  messageId: string;
  status: string;
  toEmail?: string | null;
  error?: string | null;
}

/** Sends one CLAIMED message. Never throws: every outcome is written down. */
async function sendClaimed(admin: SupabaseClient, id: string): Promise<Outcome> {
  let docId: string | null = null;
  let to: string | null = null;
  try {
    const { data, error } = await admin.rpc("guest_mail_context", { p_message_id: id });
    if (error || !data) throw new Error("Could not read the message");
    const ctx = data as MailContext;
    const kind = ctx.message?.kind;
    if (!kind || !KINDS.includes(kind)) throw new Error("Unknown kind of email");
    const r = ctx.reservation;

    // Things that no longer make sense to send
    const ended = !r || r.status === "cancelled" || r.status === "no_show";
    if ((kind === "booking_confirmation" || kind === "pre_arrival" || kind === "deposit_request") && ended) {
      await finish(admin, id, "skipped", { error: "The booking was cancelled, so this was not sent" });
      return { messageId: id, status: "skipped" };
    }
    if (kind === "deposit_request" && r?.deposit_status !== "waiting") {
      await finish(admin, id, "skipped", { error: "The deposit is no longer waiting, so the link was not sent" });
      return { messageId: id, status: "skipped" };
    }
    if (kind === "pre_arrival" && r?.status !== "confirmed") {
      await finish(admin, id, "skipped", { error: "The guest is no longer due to arrive" });
      return { messageId: id, status: "skipped" };
    }

    // Receipts: make (or fetch) the PDF first, so staff can download it even when there is no email on file.
    let doc: Doc | null = null;
    if (kind === "receipt" || kind === "refund_receipt") {
      doc = await ensureDocument(admin, ctx, kind, true);
      docId = doc.id;
    }

    to = sendableEmail(ctx.guest?.email);
    if (!to) {
      await finish(admin, id, "no_email", { error: "No email on file", documentId: docId });
      return { messageId: id, status: "no_email" };
    }

    const key = Deno.env.get("RESEND_API_KEY");
    if (!key) {
      await finish(admin, id, "failed", { to, error: "Email is not switched on yet", documentId: docId });
      return { messageId: id, status: "failed", toEmail: to, error: "Email is not switched on yet" };
    }

    const mail = buildEmail(kind, ctx, doc?.methodLabel ?? "");
    const payload: Record<string, unknown> = {
      from: Deno.env.get("RECEIPT_FROM") || DEFAULT_FROM,
      to: [to],
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    };
    const replyTo = Deno.env.get("RECEIPT_REPLY_TO");
    if (replyTo) payload["reply_to"] = replyTo;
    if (doc?.bytes) payload["attachments"] = [{ filename: pdfFileName(doc.receiptNo), content: bytesToBase64(doc.bytes) }];

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `guest-message-${id}-${ctx.message?.attempts ?? 0}`,
      },
      body: JSON.stringify(payload),
    });
    let out: { id?: string; message?: string; name?: string } = {};
    try {
      out = await res.json();
    } catch {
      /* not JSON */
    }
    if (!res.ok || !out.id) {
      const reason = `Email service said: ${out.message || out.name || `error ${res.status}`}`.slice(0, 280);
      await finish(admin, id, "failed", { to, error: reason, documentId: docId });
      return { messageId: id, status: "failed", toEmail: to, error: reason };
    }
    await finish(admin, id, "sent", { to, providerId: out.id, documentId: docId });
    return { messageId: id, status: "sent", toEmail: to };
  } catch (e) {
    const reason = short(e, "Something went wrong while sending");
    console.error("send-receipt message failed", id, reason);
    await finish(admin, id, "failed", { to, error: reason, documentId: docId });
    return { messageId: id, status: "failed", toEmail: to, error: reason };
  }
}

async function claim(admin: SupabaseClient, messageId: string | null, limit = 10): Promise<string[]> {
  const { data, error } = await admin.rpc("guest_mail_claim", { p_message_id: messageId, p_limit: limit });
  if (error) {
    console.error("guest_mail_claim failed", error.code);
    return [];
  }
  return ((data as string[] | null) ?? []).map(String);
}

function staffError(error: { code?: string; message?: string }, fallback: string) {
  if (error.code === "PGRST202" || error.code === "42883") return fail(503, "Receipts are not switched on yet.", "database_not_updated");
  const status = error.code === "42501" ? 403 : 400;
  return fail(status, error.code === "P0001" || error.code === "P0002" || error.code === "42501" ? (error.message ?? fallback) : fallback, "refused");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail(405, "Use POST");

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail(400, "Invalid request");
  }
  const action = String(body["action"] ?? "");

  let url: string;
  let admin: SupabaseClient;
  try {
    url = env("SUPABASE_URL");
    admin = createClient(url, env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  } catch {
    return fail(503, "Not set up");
  }

  // ── The database's poke ───────────────────────────────────────────────────────────────────────────────────────
  const hook = req.headers.get("x-mail-hook-secret");
  if (hook !== null) {
    const expected = Deno.env.get("MAIL_HOOK_SECRET") ?? "";
    if (!sameSecret(hook, expected)) return fail(401, "Bad secret");
    if (action !== "process") return fail(400, "Unknown action");
    const ids = await claim(admin, null, 10);
    const results: Outcome[] = [];
    for (const id of ids) results.push(await sendClaimed(admin, id));
    return json(200, { processed: results.length, sent: results.filter((r) => r.status === "sent").length });
  }

  // ── Staff ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return fail(401, "Sign in first");
  let userClient: SupabaseClient;
  try {
    userClient = createClient(url, env("SUPABASE_ANON_KEY"), {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
  } catch {
    return fail(503, "Not set up");
  }
  const { data: caller, error: callerError } = await userClient.auth.getUser();
  if (callerError || !caller.user) return fail(401, "Your session has expired. Sign in again.");

  const paymentId = typeof body["paymentId"] === "string" && UUID.test(body["paymentId"]) ? body["paymentId"] : null;
  const refundId = typeof body["refundId"] === "string" && UUID.test(body["refundId"]) ? body["refundId"] : null;
  const reservationId = typeof body["reservationId"] === "string" && UUID.test(body["reservationId"]) ? body["reservationId"] : null;

  try {
    if (action === "send") {
      const kind = String(body["kind"] ?? "") as MessageKind;
      if (!KINDS.includes(kind)) return fail(400, "Unknown kind of email");
      const { data: messageId, error } = await userClient.rpc("guest_mail_request", {
        p_kind: kind,
        p_payment_id: paymentId,
        p_refund_id: refundId,
        p_reservation_id: reservationId,
      });
      if (error) return staffError(error, "You are not allowed to send this email.");
      const id = String(messageId ?? "");
      if (!id) return fail(400, "Nothing to send.");
      const claimed = await claim(admin, id, 1);
      if (!claimed.includes(id)) return json(200, { messageId: id, status: "queued" });
      return json(200, await sendClaimed(admin, id));
    }

    if (action === "pdf") {
      if (!paymentId && !refundId) return fail(400, "Which receipt?");
      const { data: opened, error } = await userClient.rpc("receipt_open", { p_payment_id: paymentId, p_refund_id: refundId });
      if (error) return staffError(error, "You are not allowed to open this receipt.");
      let path = (opened as { storage_path?: string | null } | null)?.storage_path ?? null;
      let receiptNo = "";
      if (!path) {
        const { data, error: ctxError } = await admin.rpc("guest_mail_context", {
          p_message_id: null,
          p_payment_id: paymentId,
          p_refund_id: refundId,
        });
        if (ctxError || !data) return fail(500, "Could not make the receipt. Try again.");
        const doc = await ensureDocument(admin, data as MailContext, refundId ? "refund_receipt" : "receipt", false);
        path = doc.path;
        receiptNo = doc.receiptNo;
      }
      const name = pdfFileName(receiptNo || path.split("/").pop()?.replace(/\.pdf$/, "") || "receipt");
      const { data: signed, error: signError } = await admin.storage.from(BUCKET).createSignedUrl(path, 300, { download: name });
      if (signError || !signed?.signedUrl) return fail(500, "Could not open the receipt. Try again.");
      return json(200, { url: signed.signedUrl, fileName: name });
    }

    return fail(400, "Unknown action");
  } catch (e) {
    console.error("send-receipt error", e instanceof Error ? e.name : "unknown");
    return fail(500, "Something went wrong. The payment is safe. Try again.");
  }
});
