// Supabase Edge Function: paystack-sync
// Copies Paystack's own record of payouts (settlements) and successful transactions into the database, so the app can
// check every payout against the payments it recorded (src/features/reconciliation/match.ts). Read-only towards
// Paystack: it never charges, refunds or changes anything there, and it never touches payments, folios or balances.
//
// Who can run it
//   * The daily schedule (phase4_reconciliation_schedule.sql): sends header x-cron-secret equal to the secret
//     PAYSTACK_SYNC_CRON_SECRET.
//   * Finance, a manager or the owner, from the app's "Check now" button: their own session calls
//     paystack_sync_begin('app'), which checks the role (with two-step) and allows one check a minute.
//
// What it does
//   1. GET /settlement?from=&to=&perPage=&page=           payouts of the last WINDOW_DAYS days, every page.
//   2. GET /settlement/:id/transactions?perPage=&page=    the transactions inside each payout, every page.
//   3. GET /transaction?status=success&from=&to=&perPage=&page=   successful transactions of the same window, settled
//      or not (catches a payment Paystack took but the app never marked paid).
//   4. Upserts into paystack_settlements, paystack_settlement_items, paystack_transactions (service role). Rows are
//      never deleted. Only ids, references, amounts, fees, currency, status, channel and dates are kept: no customer
//      names, emails, phone numbers or card details.
//   5. paystack_sync_finish(...) records how it went.
//
// Paystack API, checked against docs-v2.paystack.com/docs/api/settlement and /docs/api/transaction (Nov 2026):
//   VERIFIED (listed in the docs): the three endpoints and their perPage / page / from / to (and status) query
//     parameters; settlement fields id, status, currency, total_amount, effective_amount, total_fees, total_processed,
//     deductions, settlement_date, settled_by; transaction fields id, reference, amount, fees, currency, status,
//     channel, paid_at / paidAt; meta.total, meta.page, meta.pageCount.
//   UNVERIFIED (inferred, check against one real payout before trusting the numbers):
//     - amounts are in pesewas (the docs say so for initialize/charge; the list samples look like subunits);
//     - total_processed = what guests paid, total_fees = Paystack's fees, effective_amount = what reached the bank
//       (the docs sample has 1000 processed, 5 fees, 995 total_amount, 995 effective_amount);
//     - what `deductions` holds (number, object or null). We store it only when it is a number;
//     - that from/to on /settlement filter by settlement date (not creation date).
//
// Request (JSON): { source?: "schedule" }  (anything else is treated as a Check now from the app)
// Answer: { ok, settlements, items, transactions } or { error, code }.
//
// Secrets: PAYSTACK_SECRET_KEY, PAYSTACK_SYNC_CRON_SECRET (plus Supabase's own SUPABASE_URL, SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY).
//
// Deploy (done by the main session, only after the owner says so):
//   supabase functions deploy paystack-sync --project-ref splpjwumqtfwsvdlgauo --no-verify-jwt
// (--no-verify-jwt because the schedule has no staff session; this function checks the cron secret or the session itself.)

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.119.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (status: number, message: string, code?: string) => json(status, { error: message, code });

const WINDOW_DAYS = 35;
const PER_PAGE = 100;
const MAX_PAGES = 30;

function env(name: string) {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing ${name}`);
  return v;
}

/** Same length and same bytes, without stopping early (so the time taken says nothing about the secret). */
function sameSecret(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

type Rec = Record<string, unknown>;
const int = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : typeof v === "string" && /^-?\d+$/.test(v) ? Number(v) : null);
const str = (v: unknown): string | null => (v == null || v === "" ? null : String(v));

class PaystackError extends Error {}

/** Every page of a Paystack list endpoint. */
async function listAll(secret: string, path: string, params: Record<string, string>): Promise<{ rows: Rec[]; total: number | null }> {
  const rows: Rec[] = [];
  let total: number | null = null;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const q = new URLSearchParams({ ...params, perPage: String(PER_PAGE), page: String(page) });
    const res = await fetch(`https://api.paystack.co${path}?${q}`, { headers: { Authorization: `Bearer ${secret}` } });
    let body: { status?: boolean; message?: string; data?: unknown; meta?: Rec } = {};
    try {
      body = await res.json();
    } catch {
      /* not JSON */
    }
    if (!res.ok || body.status === false) throw new PaystackError(body.message || `Paystack answered ${res.status}`);
    const data = Array.isArray(body.data) ? (body.data as Rec[]) : [];
    rows.push(...data);
    total = int(body.meta?.["total"]) ?? total;
    const pageCount = int(body.meta?.["pageCount"]);
    if (data.length === 0 || (pageCount != null ? page >= pageCount : data.length < PER_PAGE)) break;
  }
  return { rows, total };
}

const txRow = (t: Rec) => ({
  id: String(t["id"]),
  reference: String(t["reference"] ?? ""),
  amount: int(t["amount"]) ?? 0,
  fees: int(t["fees"]),
  currency: String(t["currency"] ?? "GHS"),
  status: String(t["status"] ?? ""),
  channel: str(t["channel"])?.slice(0, 40) ?? null,
  paid_at: str(t["paid_at"] ?? t["paidAt"]),
});

async function upsert(admin: SupabaseClient, table: string, rows: Rec[]) {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await admin.from(table).upsert(rows.slice(i, i + 500), { onConflict: "id" });
    if (error) throw new Error(`Saving ${table} failed (${error.code ?? "unknown"})`);
  }
}

async function sync(admin: SupabaseClient, secret: string) {
  const to = new Date();
  const from = new Date(to.getTime() - WINDOW_DAYS * 86_400_000);
  const range = { from: from.toISOString(), to: to.toISOString() };

  // 1 and 2: payouts and what is inside each
  const settlements = await listAll(secret, "/settlement", range);
  let itemCount = 0;
  for (const s of settlements.rows) {
    if (s["id"] == null) continue;
    const id = String(s["id"]);
    const items = await listAll(secret, `/settlement/${encodeURIComponent(id)}/transactions`, {});
    const itemRows = items.rows.filter((t) => t["id"] != null).map((t) => {
      const { id: txId, reference, amount, fees, currency, status, channel, paid_at } = txRow(t);
      return { id: txId, settlement_id: id, reference, amount, fees, currency, status, channel, paid_at };
    });
    // The payout row first (the items point at it), with the item counts that the app checks.
    await upsert(admin, "paystack_settlements", [
      {
        id,
        status: String(s["status"] ?? "unknown"),
        currency: String(s["currency"] ?? "GHS"),
        total_processed: int(s["total_processed"]),
        total_fees: int(s["total_fees"]),
        deductions: int(s["deductions"]),
        total_amount: int(s["total_amount"]),
        effective_amount: int(s["effective_amount"]),
        settlement_date: str(s["settlement_date"]),
        settled_by: str(s["settled_by"])?.slice(0, 80) ?? null,
        item_count: itemRows.length,
        item_total: items.total,
        updated_at: new Date().toISOString(),
      },
    ]);
    await upsert(admin, "paystack_settlement_items", itemRows);
    itemCount += itemRows.length;
  }

  // 3. Successful transactions, settled or not
  const txs = await listAll(secret, "/transaction", { ...range, status: "success" });
  const txRows = txs.rows.filter((t) => t["id"] != null).map(txRow);
  await upsert(admin, "paystack_transactions", txRows);

  return { settlements: settlements.rows.length, items: itemCount, transactions: txRows.length };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail(405, "Use POST");

  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!secret) return fail(503, "Paystack is not switched on yet.", "paystack_not_configured");

  const url = env("SUPABASE_URL");
  const admin = createClient(url, env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

  const cronSecret = Deno.env.get("PAYSTACK_SYNC_CRON_SECRET") ?? "";
  const fromSchedule = sameSecret(req.headers.get("x-cron-secret") ?? "", cronSecret);

  let runId: number;
  if (fromSchedule) {
    const { data, error } = await admin.rpc("paystack_sync_begin", { p_source: "schedule" });
    if (error) return fail(503, "The payout check is not switched on yet.", "database_not_updated");
    runId = Number(data);
  } else {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return fail(401, "Sign in first");
    const userClient = createClient(url, env("SUPABASE_ANON_KEY"), {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const { data: caller, error: callerError } = await userClient.auth.getUser();
    if (callerError || !caller.user) return fail(401, "Your session has expired. Sign in again.");
    // The database decides: finance, manager or owner (with two-step), at most once a minute.
    const { data, error } = await userClient.rpc("paystack_sync_begin", { p_source: "app" });
    if (error) {
      if (error.code === "PGRST202" || error.code === "42883") return fail(503, "The payout check is not switched on yet.", "database_not_updated");
      if (error.code === "P0001") return fail(429, error.message, "too_soon");
      return fail(403, "Only finance staff, managers and owners can check Paystack payouts.", "not_allowed");
    }
    runId = Number(data);
  }

  try {
    const counts = await sync(admin, secret);
    await admin.rpc("paystack_sync_finish", {
      p_run_id: runId,
      p_ok: true,
      p_settlements: counts.settlements,
      p_items: counts.items,
      p_transactions: counts.transactions,
      p_error: null,
    });
    return json(200, { ok: true, ...counts });
  } catch (e) {
    const message = e instanceof PaystackError ? `Paystack: ${e.message}` : e instanceof Error ? e.message : "unknown error";
    console.error("paystack-sync failed", message);
    await admin.rpc("paystack_sync_finish", {
      p_run_id: runId,
      p_ok: false,
      p_settlements: null,
      p_items: null,
      p_transactions: null,
      p_error: message,
    });
    return fail(502, e instanceof PaystackError ? "Paystack could not be reached or refused. Try again later." : "The check did not finish. Try again later.", "sync_failed");
  }
});
