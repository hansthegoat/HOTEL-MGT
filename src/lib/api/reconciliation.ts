import { FunctionsFetchError } from "@supabase/supabase-js";
import { subDays } from "date-fns";
import { supabase } from "../supabase";
import type { AppPayment, PsSettlement, PsTransaction, ReconInputs } from "@/features/reconciliation/match";

/**
 * Paystack payout matching (read side). The Edge Function paystack-sync copies Paystack's payouts into
 * paystack_settlements / paystack_settlement_items / paystack_transactions (docs/database/phase4_reconciliation.sql);
 * this reads them, plus the app's own payments, for src/features/reconciliation/match.ts. Owner, manager and finance
 * only (row-level security). Nothing here writes.
 */

export const RECON_NOT_SWITCHED_ON_MESSAGE = "Payout checking is not switched on yet. The owner needs to apply the latest database changes.";

/** The tables are not there yet (script not applied). */
export class ReconNotSwitchedOnError extends Error {
  constructor() {
    super(RECON_NOT_SWITCHED_ON_MESSAGE);
    this.name = "ReconNotSwitchedOnError";
  }
}
export const reconNotSwitchedOn = (e: unknown) => e instanceof ReconNotSwitchedOnError;

/** How far back payouts and payments are read. Matches WINDOW_DAYS in edge-functions/paystack-sync. */
export const RECON_WINDOW_DAYS = 35;

export interface SyncRun {
  startedAt: string;
  finishedAt: string | null;
  ok: boolean | null;
  source: "app" | "schedule";
  error: string | null;
}

export interface ReconData extends ReconInputs {
  lastRun: SyncRun | null;
  lastGoodRun: SyncRun | null;
}

type Rec = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const numOrNull = (v: unknown): number | null => (v == null || v === "" ? null : Number(v));
const one = (v: unknown): Rec => (Array.isArray(v) ? ((v[0] as Rec) ?? {}) : ((v as Rec) ?? {}));

const missingTable = (e: { code?: string } | null) => e?.code === "42P01" || e?.code === "PGRST205" || e?.code === "PGRST200";

function rows(res: { data: unknown; error: { code?: string } | null }): Rec[] {
  if (res.error) {
    if (missingTable(res.error)) throw new ReconNotSwitchedOnError();
    throw res.error;
  }
  return (res.data ?? []) as Rec[];
}

const toTx = (r: Rec, settlementId: string | null): PsTransaction => ({
  paystackId: String(r["id"]),
  settlementId,
  reference: String(r["reference"] ?? ""),
  amount: Number(r["amount"] ?? 0),
  fees: numOrNull(r["fees"]),
  currency: String(r["currency"] ?? "GHS"),
  status: String(r["status"] ?? ""),
  paidAt: str(r["paid_at"]),
});

const toRun = (r: Rec | undefined): SyncRun | null =>
  r
    ? {
        startedAt: String(r["started_at"]),
        finishedAt: str(r["finished_at"]),
        ok: typeof r["ok"] === "boolean" ? r["ok"] : null,
        source: r["source"] === "schedule" ? "schedule" : "app",
        error: str(r["error"]),
      }
    : null;

/** The app's MoMo, card and bank-transfer payments of the window, with the guest. */
export async function getAppPayments(since: string): Promise<AppPayment[]> {
  const data = rows(
    await supabase
      .from("payments")
      .select("id, reference, amount, status, method, via_paystack, confirmed_at, created_at, receipt_no, folio:folios(reservation:reservations(id, guest:guests(full_name)))")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(2000),
  );
  return data.map((p) => {
    const res = one(one(p["folio"])["reservation"]);
    return {
      id: String(p["id"]),
      reference: String(p["reference"] ?? ""),
      amount: Number(p["amount"] ?? 0),
      status: String(p["status"] ?? ""),
      method: String(p["method"] ?? ""),
      viaPaystack: p["via_paystack"] === true,
      confirmedAt: str(p["confirmed_at"]),
      createdAt: String(p["created_at"]),
      guest: str(one(res["guest"])["full_name"]) ?? "A guest",
      reservationId: str(res["id"]),
      receiptNo: String(p["receipt_no"] ?? ""),
    };
  });
}

export async function getReconciliation(now: Date = new Date()): Promise<ReconData> {
  const since = subDays(now, RECON_WINDOW_DAYS).toISOString();
  // Payments are read a little further back than the payouts, so a payout early in the window still finds its payments.
  const paymentsSince = subDays(now, RECON_WINDOW_DAYS + 7).toISOString();

  const [settlementRows, txRows, runRows, payments] = await Promise.all([
    supabase
      .from("paystack_settlements")
      .select("id, status, currency, total_processed, total_fees, deductions, total_amount, effective_amount, settlement_date, item_count, item_total")
      .gte("settlement_date", since)
      .order("settlement_date", { ascending: false })
      .limit(200)
      .then(rows),
    supabase
      .from("paystack_transactions")
      .select("id, reference, amount, fees, currency, status, paid_at")
      .gte("paid_at", since)
      .limit(2000)
      .then(rows),
    supabase
      .from("paystack_sync_runs")
      .select("started_at, finished_at, ok, source, error")
      .order("started_at", { ascending: false })
      .limit(20)
      .then(rows),
    getAppPayments(paymentsSince),
  ]);

  const settlements: PsSettlement[] = settlementRows.map((s) => ({
    id: String(s["id"]),
    status: String(s["status"] ?? ""),
    currency: String(s["currency"] ?? "GHS"),
    totalProcessed: numOrNull(s["total_processed"]),
    totalFees: numOrNull(s["total_fees"]),
    deductions: numOrNull(s["deductions"]),
    totalAmount: numOrNull(s["total_amount"]),
    effectiveAmount: numOrNull(s["effective_amount"]),
    settlementDate: str(s["settlement_date"]),
    itemCount: Number(s["item_count"] ?? 0),
    itemTotal: numOrNull(s["item_total"]),
  }));

  let items: PsTransaction[] = [];
  if (settlements.length > 0) {
    const itemRows = rows(
      await supabase
        .from("paystack_settlement_items")
        .select("id, settlement_id, reference, amount, fees, currency, status, paid_at")
        .in("settlement_id", settlements.map((s) => s.id))
        .limit(5000),
    );
    items = itemRows.map((r) => toTx(r, String(r["settlement_id"])));
  }

  const lastRun = toRun(runRows[0]);
  const lastGoodRun = toRun(runRows.find((r) => r["ok"] === true));
  return {
    settlements,
    items,
    transactions: txRows.map((r) => toTx(r, null)),
    payments,
    // Only judge "not paid out" once Paystack has been read at least once.
    coveredFrom: lastGoodRun ? since : null,
    lastRun,
    lastGoodRun,
  };
}

export interface SyncResult {
  settlements: number;
  items: number;
  transactions: number;
}

/** "Check now": asks the paystack-sync Edge Function to read Paystack again. One plain sentence on failure. */
export async function runPaystackSync(): Promise<SyncResult> {
  const { data, error } = await supabase.functions.invoke("paystack-sync", { body: { source: "app" } });
  if (error) {
    const ctx = (error as { context?: unknown }).context;
    let body: { error?: string; code?: string } = {};
    if (ctx instanceof Response) {
      try {
        body = (await ctx.clone().json()) as typeof body;
      } catch {
        /* not JSON */
      }
    } else if (error instanceof FunctionsFetchError) {
      if (typeof navigator !== "undefined" && navigator.onLine === false) throw new Error("No connection. Try again when you are back online.");
      throw new Error("Payout checking is not switched on yet.");
    }
    throw new Error(body.error ?? "The check did not finish. Try again later.");
  }
  const d = (data ?? {}) as Partial<SyncResult>;
  return { settlements: Number(d.settlements ?? 0), items: Number(d.items ?? 0), transactions: Number(d.transactions ?? 0) };
}
