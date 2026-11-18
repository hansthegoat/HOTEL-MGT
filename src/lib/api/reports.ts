import { supabase } from "../supabase";
import { periodBounds, type AuditRow, type ChargeRow, type PayRow, type ResRow } from "@/features/reports/calc";

/** Read-only report data for a date range. Phase 3 columns may be missing, so rows are read with select("*"). */
export interface ReportData {
  payments: PayRow[];
  charges: ChargeRow[];
  reservations: ResRow[];
  owed: ResRow[];
  audits: AuditRow[];
  activeRooms: number;
}

type Row = Record<string, unknown>;
const s = (v: unknown) => (typeof v === "string" ? v : "");
const n = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const one = (v: unknown): Row | null => (Array.isArray(v) ? ((v[0] as Row) ?? null) : ((v as Row) ?? null));

function mapRes(r: Row): ResRow {
  const guest = one(r["guest"]);
  const unit = one(r["unit"]);
  return {
    id: s(r["id"]),
    guest: s(guest?.["full_name"]) || "Guest",
    unit: s(unit?.["name"]) || "Room",
    checkIn: s(r["check_in"]),
    checkOut: s(r["check_out"]),
    status: s(r["status"]),
    balance: n(r["balance"]),
    createdAt: s(r["created_at"]),
    cancelledAt: s(r["cancelled_at"]) || null,
    checkedOutAt: s(r["checked_out_at"]) || null,
  };
}
const RES_SELECT = "*, guest:guests(full_name), unit:units(name)";

export async function getReportData(from: string, to: string): Promise<ReportData> {
  const { startIso, endIso } = periodBounds({ from, to });
  const [pay, chg, stays, made, owed, aud, units] = await Promise.all([
    supabase
      .from("payments")
      .select("*, folio:folios(reservation:reservations(id, guest:guests(full_name)))")
      .gte("created_at", startIso)
      .lt("created_at", endIso),
    supabase
      .from("charges")
      .select("amount, created_at, description")
      .ilike("description", "Room charge - %")
      .gte("created_at", startIso)
      .lt("created_at", endIso),
    supabase.from("reservations").select(RES_SELECT).lte("check_in", to).gte("check_out", from).limit(2000),
    supabase.from("reservations").select(RES_SELECT).gte("created_at", startIso).lt("created_at", endIso).limit(2000),
    supabase.from("reservations").select(RES_SELECT).eq("status", "checked_out").gt("balance", 0).limit(500),
    supabase.from("night_audits").select("business_date, status").gte("business_date", from).lte("business_date", to),
    supabase.from("units").select("*"),
  ]);
  for (const r of [pay, chg, stays, made, owed, aud, units]) if (r.error) throw r.error;

  const byId = new Map<string, ResRow>();
  for (const r of [...((stays.data ?? []) as Row[]), ...((made.data ?? []) as Row[])]) byId.set(s(r["id"]), mapRes(r));

  return {
    payments: ((pay.data ?? []) as Row[]).map((p) => {
      const rv = one(one(p["folio"])?.["reservation"]);
      return {
        id: s(p["id"]),
        amount: n(p["amount"]),
        method: s(p["method"]),
        status: s(p["status"]),
        at: s(p["created_at"]),
        guest: s(one(rv?.["guest"])?.["full_name"]) || "Guest",
        reservationId: s(rv?.["id"]) || null,
      };
    }),
    charges: ((chg.data ?? []) as Row[]).map((c) => ({ amount: n(c["amount"]), at: s(c["created_at"]) })),
    reservations: [...byId.values()],
    owed: ((owed.data ?? []) as Row[]).map(mapRes),
    audits: ((aud.data ?? []) as Row[]).map((a) => ({ businessDate: s(a["business_date"]), status: s(a["status"]) })),
    activeRooms: ((units.data ?? []) as Row[]).filter((u) => u["active"] !== false).length,
  };
}
