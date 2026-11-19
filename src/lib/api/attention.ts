import { format, subDays } from "date-fns";
import { supabase } from "../supabase";
import { getReconciliation } from "./reconciliation";
import type { ReconInputs } from "@/features/reconciliation/match";

/**
 * Raw rows for the owner's "Needs your attention" list. Each source is read on its own: if one
 * table is missing (a database script not applied yet) or this role may not read it, that source
 * is skipped and the rest still show. The sentences are built in src/features/attention/build.ts.
 */

export type SourceId =
  | "checkouts"
  | "booking_events"
  | "stays"
  | "faults"
  | "rooms"
  | "night_audit"
  | "staff_changes"
  | "deposits"
  | "refunds"
  | "payments"
  | "skipped_charges"
  | "reconciliation"
  | "extras"
  | "id_overrides";

export interface CheckoutRow {
  id: string;
  guest: string;
  room: string;
  /** What the folios still owe now (not what was owed at checkout). */
  owing: number;
  leftOwing: number;
  reason: string | null;
  note: string | null;
  at: string;
  byId: string | null;
}
export interface StayDates {
  unitId: string;
  checkIn: string;
  checkOut: string;
}
export interface BookingEventRow {
  id: number;
  reservationId: string;
  event: "cancelled" | "no_show" | "changed";
  reason: string | null;
  by: string | null;
  at: string;
  guest: string;
  room: string;
  /** Money on the bill: folio balances, or the booking balance. */
  onBill: number;
  old: StayDates | null;
  next: StayDates | null;
}
export interface StayRow {
  id: string;
  guest: string;
  room: string;
  status: "confirmed" | "checked_in";
  checkIn: string;
  checkOut: string;
}
export interface FaultRow {
  id: string;
  unitId: string;
  room: string;
  category: string;
  description: string;
  assignee: string | null;
  createdAt: string;
}
export interface UnitRow {
  id: string;
  name: string;
  status: string;
  rate: number;
  blockedAt: string | null;
  blockReason: string | null;
}
export interface NightAuditRow {
  businessDate: string;
  status: string;
}
export interface StaffChangeRow {
  id: number;
  at: string;
  by: string | null;
  person: string;
  kind: "added" | "roles" | "removed" | "back";
  added: string[];
  removed: string[];
}

/** A booking whose deposit needs a person: to refund, or a hold released because nothing was paid. */
export interface DepositAttentionRow {
  id: string;
  kind: "refund" | "released";
  guest: string;
  room: string;
  amount: number | null;
  checkIn: string;
  /** When the hold was released (released), or when the booking was cancelled (refund). */
  at: string;
}

/** A refund that is still open (asked for, approved, sent or failed). Only the ones waiting for approval become items. */
export interface RefundAttentionRow {
  id: string;
  reservationId: string;
  kind: string;
  status: "requested" | "approved" | "sent" | "failed" | "rejected";
  amount: number;
  guest: string;
  by: string | null;
  at: string;
  /** When it was approved or declined, if it was. */
  decidedAt?: string | null;
}

/** A payment that failed, or one a person confirmed (bank transfer, older manual confirmations). */
export interface PaymentAttentionRow {
  id: string;
  reservationId: string | null;
  guest: string;
  method: string;
  status: "failed" | "confirmed";
  amount: number;
  createdAt: string;
  confirmedAt: string | null;
  /** The person who confirmed it (null when Paystack confirmed it by itself). */
  confirmedById: string | null;
}

/** A room the night audit could not charge (no rate, or no bill open). */
export interface SkippedChargeRow {
  businessDate: string;
  reservationId: string | null;
  kind: string;
  message: string;
}

/** An extra the owner should know about: a changed price, a custom line, one added after check-out, or a void. */
export interface ExtraAttentionRow {
  id: string;
  reservationId: string;
  guest: string;
  room: string;
  description: string;
  amount: number;
  listPrice: number | null;
  unitPrice: number | null;
  priceOverride: boolean;
  afterCheckout: boolean;
  reason: string | null;
  by: string | null;
  at: string;
  voidedAt: string | null;
  voidedBy: string | null;
  voidReason: string | null;
}

/** A guest checked in without an ID (manager override). */
export interface IdOverrideRow {
  reservationId: string;
  guest: string;
  room: string;
  reason: string | null;
  by: string | null;
  at: string;
}

export interface AttentionInputs {
  today: string;
  checkouts: CheckoutRow[];
  bookingEvents: BookingEventRow[];
  stays: StayRow[];
  faults: FaultRow[];
  units: UnitRow[];
  nightAudits: NightAuditRow[];
  staffChanges: StaffChangeRow[];
  /** Deposits to refund and holds released. Optional: absent before phase3_deposits.sql. */
  deposits?: DepositAttentionRow[];
  /** Open refunds. Optional: absent before phase3_refunds.sql. */
  refunds?: RefundAttentionRow[];
  /** Failed and person-confirmed payments of the last 30 days. Optional. */
  payments?: PaymentAttentionRow[];
  /** Room charges the night audit skipped in the last 7 days. Optional. */
  skippedCharges?: SkippedChargeRow[];
  /** Paystack payouts and the app's payments, for the payout check. Optional: absent before phase4_reconciliation.sql. */
  reconciliation?: ReconInputs;
  /** Flagged extras. Optional: absent before phase4_extras.sql. */
  extras?: ExtraAttentionRow[];
  /** Check-ins without an ID. Optional: absent before phase4_guest_id.sql. */
  idOverrides?: IdOverrideRow[];
  /** Sources that could not be read (table missing, no access). Left out quietly, never a failure. */
  skipped: SourceId[];
  /** Staff names by id, when this person may read them. */
  names: Record<string, string>;
}

type Rec = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const num = (v: unknown): number => Number(v ?? 0) || 0;
const one = (v: unknown): Rec => (Array.isArray(v) ? ((v[0] as Rec) ?? {}) : ((v as Rec) ?? {}));
const sumBalances = (f: unknown): number => (Array.isArray(f) ? f : []).reduce((s: number, x: Rec) => s + num(x["balance"]), 0);

const HISTORY_DAYS = 30;

async function guarded<T>(id: SourceId, skipped: SourceId[], fallback: T, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch {
    skipped.push(id);
    return fallback;
  }
}

function must(res: { data: unknown; error: unknown }): Rec[] {
  if (res.error) throw res.error;
  return (res.data ?? []) as Rec[];
}

export async function getAttentionInputs(): Promise<AttentionInputs> {
  const skipped: SourceId[] = [];
  const today = format(new Date(), "yyyy-MM-dd");
  const from = subDays(new Date(), HISTORY_DAYS).toISOString();

  const [staffRows, checkouts, bookingEvents, stays, faults, units, nightAudits, staffChanges, deposits, refunds, payments, skippedCharges, reconciliation, extras, idOverrides] = await Promise.all([
    supabase
      .from("staff")
      .select("id, full_name")
      .then((r) => (r.error ? [] : ((r.data ?? []) as Rec[]))),
    guarded("checkouts", skipped, [] as CheckoutRow[], async () => {
      const rows = must(
        await supabase
          .from("reservations")
          .select(
            "id, checked_out_at, checked_out_by, checkout_balance, checkout_balance_reason, checkout_balance_note, guest:guests(full_name), unit:units(name), folios(balance)",
          )
          .eq("status", "checked_out")
          .gt("checkout_balance", 0)
          .gte("checked_out_at", from)
          .order("checked_out_at", { ascending: false })
          .limit(100),
      );
      return rows
        .map((r) => ({
          id: String(r["id"]),
          guest: str(one(r["guest"])["full_name"]) ?? "A guest",
          room: str(one(r["unit"])["name"]) ?? "a room",
          owing: sumBalances(r["folios"]),
          leftOwing: num(r["checkout_balance"]),
          reason: str(r["checkout_balance_reason"]),
          note: str(r["checkout_balance_note"]),
          at: String(r["checked_out_at"]),
          byId: str(r["checked_out_by"]),
        }))
        .filter((r) => r.owing > 0);
    }),
    guarded("booking_events", skipped, [] as BookingEventRow[], async () => {
      const rows = must(
        await supabase
          .from("reservation_events")
          .select(
            "id, reservation_id, event, reason, actor_name, at, details, reservation:reservations(balance, guest:guests(full_name), unit:units(name), folios(balance))",
          )
          .in("event", ["cancelled", "no_show", "changed"])
          .gte("at", from)
          .order("at", { ascending: false })
          .limit(200),
      );
      const side = (v: unknown): StayDates | null => {
        const o = v as Rec | undefined;
        return o && o["check_in"] && o["check_out"]
          ? { unitId: String(o["unit_id"] ?? ""), checkIn: String(o["check_in"]), checkOut: String(o["check_out"]) }
          : null;
      };
      return rows.map((r) => {
        const res = one(r["reservation"]);
        const d = (r["details"] ?? {}) as Rec;
        return {
          id: num(r["id"]),
          reservationId: String(r["reservation_id"]),
          event: r["event"] as BookingEventRow["event"],
          reason: str(r["reason"]),
          by: str(r["actor_name"]),
          at: String(r["at"]),
          guest: str(one(res["guest"])["full_name"]) ?? "A guest",
          room: str(one(res["unit"])["name"]) ?? "a room",
          onBill: Math.max(sumBalances(res["folios"]), num(res["balance"])),
          old: side(d["old"]),
          next: side(d["new"]),
        };
      });
    }),
    guarded("stays", skipped, [] as StayRow[], async () => {
      const rows = must(
        await supabase
          .from("reservations")
          .select("id, status, check_in, check_out, guest:guests(full_name), unit:units(name)")
          .or(`and(status.eq.confirmed,check_in.lt.${today}),and(status.eq.checked_in,check_out.lt.${today})`)
          .limit(100),
      );
      return rows.map((r) => ({
        id: String(r["id"]),
        guest: str(one(r["guest"])["full_name"]) ?? "A guest",
        room: str(one(r["unit"])["name"]) ?? "a room",
        status: r["status"] as StayRow["status"],
        checkIn: String(r["check_in"]),
        checkOut: String(r["check_out"]),
      }));
    }),
    guarded("faults", skipped, [] as FaultRow[], async () => {
      const rows = must(
        await supabase
          .from("maintenance_issues")
          .select("id, unit_id, category, description, assignee_name, created_at, unit:units(name)")
          .eq("priority", "critical")
          .not("status", "in", "(resolved,cancelled)")
          .order("created_at", { ascending: false })
          .limit(50),
      );
      return rows.map((r) => ({
        id: String(r["id"]),
        unitId: String(r["unit_id"]),
        room: str(one(r["unit"])["name"]) ?? "a room",
        category: String(r["category"] ?? "Fault"),
        description: String(r["description"] ?? ""),
        assignee: str(r["assignee_name"]),
        createdAt: String(r["created_at"]),
      }));
    }),
    guarded("rooms", skipped, [] as UnitRow[], async () => {
      const rows = must(await supabase.from("units").select("id, name, status, rate, blocked_at, block_reason, active"));
      return rows.filter((r) => r["active"] !== false).map((r) => ({
        id: String(r["id"]),
        name: String(r["name"]),
        status: String(r["status"]),
        rate: num(r["rate"]),
        blockedAt: str(r["blocked_at"]),
        blockReason: str(r["block_reason"]),
      }));
    }),
    guarded("night_audit", skipped, [] as NightAuditRow[], async () => {
      const rows = must(
        await supabase.from("night_audits").select("business_date, status").gte("business_date", format(subDays(new Date(), 7), "yyyy-MM-dd")),
      );
      return rows.map((r) => ({ businessDate: String(r["business_date"]), status: String(r["status"]) }));
    }),
    guarded("staff_changes", skipped, [] as StaffChangeRow[], async () => {
      const rows = must(
        await supabase
          .from("audit_log")
          .select("id, at, actor_name, action, old_data, new_data")
          .eq("table_name", "staff")
          .gte("at", from)
          .order("at", { ascending: false })
          .limit(100),
      );
      return rows.map(staffChangeFromAudit).filter((c): c is StaffChangeRow => c !== null);
    }),
    // Skipped quietly when the deposit columns do not exist yet (script not applied) or this role may not read them.
    guarded("deposits", skipped, [] as DepositAttentionRow[], async () => {
      const rows = must(
        await supabase
          .from("reservations")
          .select("id, check_in, cancelled_at, deposit_due, deposit_status, guest:guests(full_name), unit:units(name)")
          .in("deposit_status", ["refund_due", "released"])
          .order("cancelled_at", { ascending: false })
          .limit(100),
      );
      return rows
        .map((r): DepositAttentionRow => ({
          id: String(r["id"]),
          kind: r["deposit_status"] === "refund_due" ? "refund" : "released",
          guest: str(one(r["guest"])["full_name"]) ?? "A guest",
          room: str(one(r["unit"])["name"]) ?? "a room",
          amount: r["deposit_due"] == null ? null : num(r["deposit_due"]),
          checkIn: String(r["check_in"]),
          at: str(r["cancelled_at"]) ?? new Date().toISOString(),
        }))
        // Released holds are news for a week; refunds stay until someone deals with them.
        .filter((d) => d.kind === "refund" || d.at >= subDays(new Date(), 7).toISOString());
    }),
    // Skipped quietly when the refunds table does not exist yet (script not applied) or this role may not read it.
    guarded("refunds", skipped, [] as RefundAttentionRow[], async () => {
      const rows = must(
        await supabase
          .from("refunds")
          .select("id, reservation_id, kind, status, amount, requested_by_name, created_at, decided_at, reservation:reservations(guest:guests(full_name))")
          .in("status", ["requested", "approved", "sent", "failed", "rejected"])
          .order("created_at", { ascending: false })
          .limit(100),
      );
      return rows.map(
        (r): RefundAttentionRow => ({
          id: String(r["id"]),
          reservationId: String(r["reservation_id"]),
          kind: String(r["kind"]),
          status: r["status"] as RefundAttentionRow["status"],
          amount: num(r["amount"]),
          guest: str(one(one(r["reservation"])["guest"])["full_name"]) ?? "A guest",
          by: str(r["requested_by_name"]),
          at: String(r["created_at"]),
          decidedAt: str(r["decided_at"]),
        }),
      );
    }),
    guarded("payments", skipped, [] as PaymentAttentionRow[], async () => {
      const rows = must(
        await supabase
          .from("payments")
          .select("id, method, status, amount, created_at, confirmed_at, confirmed_by, folio:folios(reservation:reservations(id, guest:guests(full_name)))")
          .or("status.eq.failed,and(status.eq.confirmed,confirmed_by.not.is.null)")
          .gte("created_at", from)
          .order("created_at", { ascending: false })
          .limit(300),
      );
      return rows.map((p): PaymentAttentionRow => {
        const res = one(one(p["folio"])["reservation"]);
        return {
          id: String(p["id"]),
          reservationId: str(res["id"]),
          guest: str(one(res["guest"])["full_name"]) ?? "A guest",
          method: String(p["method"] ?? ""),
          status: p["status"] === "failed" ? "failed" : "confirmed",
          amount: num(p["amount"]),
          createdAt: String(p["created_at"]),
          confirmedAt: str(p["confirmed_at"]),
          confirmedById: str(p["confirmed_by"]),
        };
      });
    }),
    guarded("skipped_charges", skipped, [] as SkippedChargeRow[], async () => {
      const rows = must(
        await supabase
          .from("night_audits")
          .select("business_date, results")
          .gte("business_date", format(subDays(new Date(), 7), "yyyy-MM-dd")),
      );
      return rows.flatMap((a) => {
        const ex = ((a["results"] ?? {}) as Rec)["exceptions"];
        return (Array.isArray(ex) ? (ex as Rec[]) : [])
          .filter((e) => e["kind"] === "no_rate" || e["kind"] === "no_folio")
          .map((e) => ({
            businessDate: String(a["business_date"]),
            reservationId: str(e["reservation_id"]),
            kind: String(e["kind"]),
            message: str(e["message"]) ?? "A room charge was not posted",
          }));
      });
    }),
    // Skipped quietly when the payout tables do not exist yet (phase4_reconciliation.sql not applied) or this role may not read them.
    guarded("reconciliation", skipped, undefined as ReconInputs | undefined, async () => getReconciliation()),
    // Skipped quietly before phase4_extras.sql
    guarded("extras", skipped, [] as ExtraAttentionRow[], async () => {
      const rows = must(
        await supabase
          .from("charges")
          .select(
            "id, description, amount, list_price, unit_price, price_override, after_checkout, price_reason, created_by_name, created_at, voided_at, voided_by_name, void_reason, folio:folios(reservation_id, reservation:reservations(guest:guests(full_name), unit:units(name)))",
          )
          .eq("kind", "extra")
          .or("price_override.eq.true,after_checkout.eq.true,voided_at.not.is.null")
          .gte("created_at", from)
          .order("created_at", { ascending: false })
          .limit(100),
      );
      return rows.map((r): ExtraAttentionRow => {
        const folio = one(r["folio"]);
        const res = one(folio["reservation"]);
        return {
          id: String(r["id"]),
          reservationId: String(folio["reservation_id"] ?? ""),
          guest: str(one(res["guest"])["full_name"]) ?? "A guest",
          room: str(one(res["unit"])["name"]) ?? "a room",
          description: String(r["description"] ?? ""),
          amount: num(r["amount"]),
          listPrice: r["list_price"] == null ? null : num(r["list_price"]),
          unitPrice: r["unit_price"] == null ? null : num(r["unit_price"]),
          priceOverride: r["price_override"] === true,
          afterCheckout: r["after_checkout"] === true,
          reason: str(r["price_reason"]),
          by: str(r["created_by_name"]),
          at: String(r["created_at"]),
          voidedAt: str(r["voided_at"]),
          voidedBy: str(r["voided_by_name"]),
          voidReason: str(r["void_reason"]),
        };
      });
    }),
    // Skipped quietly before phase4_guest_id.sql (and for roles that may not read the register)
    guarded("id_overrides", skipped, [] as IdOverrideRow[], async () => {
      const rows = must(
        await supabase
          .from("guest_register")
          .select("reservation_id, guest_name, unit_name, no_id_reason, checked_in_by_name, checked_in_at")
          .not("no_id_reason", "is", null)
          .gte("checked_in_at", from)
          .order("checked_in_at", { ascending: false })
          .limit(100),
      );
      return rows.map((r): IdOverrideRow => ({
        reservationId: String(r["reservation_id"]),
        guest: str(r["guest_name"]) ?? "A guest",
        room: str(r["unit_name"]) ?? "a room",
        reason: str(r["no_id_reason"]),
        by: str(r["checked_in_by_name"]),
        at: String(r["checked_in_at"]),
      }));
    }),
  ]);

  const names: Record<string, string> = {};
  for (const s of staffRows) names[String(s["id"])] = String(s["full_name"] ?? "");

  return {
    today,
    checkouts,
    bookingEvents,
    stays,
    faults,
    units,
    nightAudits,
    staffChanges,
    deposits,
    refunds,
    payments,
    skippedCharges,
    extras,
    idOverrides,
    ...(reconciliation ? { reconciliation } : {}),
    skipped,
    names,
  };
}

const rolesOf = (d: Rec | null | undefined): string[] => (Array.isArray(d?.["roles"]) ? (d["roles"] as unknown[]).map(String) : []);

/** Turns one audit_log staff row into a staff change, or null when nothing about access changed. */
export function staffChangeFromAudit(r: Rec): StaffChangeRow | null {
  const oldD = (r["old_data"] ?? null) as Rec | null;
  const newD = (r["new_data"] ?? null) as Rec | null;
  const base = {
    id: num(r["id"]),
    at: String(r["at"]),
    by: str(r["actor_name"]),
    person: str(newD?.["full_name"]) ?? str(oldD?.["full_name"]) ?? "Someone",
  };
  if (r["action"] === "insert") return { ...base, kind: "added", added: rolesOf(newD), removed: [] };
  if (r["action"] !== "update" || !oldD || !newD) return null;
  const before = rolesOf(oldD);
  const after = rolesOf(newD);
  const added = after.filter((x) => !before.includes(x));
  const removed = before.filter((x) => !after.includes(x));
  if (added.length || removed.length) return { ...base, kind: "roles", added, removed };
  if (oldD["active"] === true && newD["active"] === false) return { ...base, kind: "removed", added: [], removed: after };
  if (oldD["active"] === false && newD["active"] === true) return { ...base, kind: "back", added: after, removed: [] };
  return null;
}
