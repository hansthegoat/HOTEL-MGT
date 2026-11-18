import { supabase } from "../supabase";
import { callRpc } from "./rpc";
import type { ChargeRow, ExtraCategory, Service } from "@/features/extras/extras-logic";

/**
 * Extras on the bill. Reads are plain selects (RLS decides who sees what); every write is a database
 * function (docs/database/phase4_extras.sql): the browser never writes charges or the price list.
 */

type Rec = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0) || 0;
const numOrNull = (v: unknown) => (v == null ? null : Number(v));
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

/** Table or column not there yet: the database script has not been applied. */
const notApplied = (e: { code?: string } | null | undefined) =>
  e?.code === "42P01" || e?.code === "42703" || e?.code === "PGRST200" || e?.code === "PGRST204" || e?.code === "PGRST205";

export async function getServices(): Promise<Service[] | null> {
  const { data, error } = await supabase.from("services").select("id, name, category, price, active").order("name");
  if (error) {
    if (notApplied(error)) return null;
    throw error;
  }
  return ((data ?? []) as Rec[]).map((r) => ({
    id: String(r["id"]),
    name: String(r["name"]),
    category: String(r["category"]) as ExtraCategory,
    price: num(r["price"]),
    active: r["active"] !== false,
  }));
}

export async function saveService(s: { id?: string | undefined; name: string; category: ExtraCategory; price: number; active: boolean }) {
  return callRpc<{ id: string }>("save_service", {
    p_id: s.id ?? null,
    p_name: s.name,
    p_category: s.category,
    p_price: s.price,
    p_active: s.active,
  });
}

export interface PostExtraResult {
  charge_id: string;
  amount: number;
  description: string;
  changed: boolean;
  flagged: boolean;
  folio_balance?: number;
}

export async function postExtraCharge(input: {
  requestId: string;
  reservationId: string;
  serviceId: string | null;
  name: string | null;
  category: ExtraCategory | null;
  quantity: number;
  unitPrice: number;
  reason: string | null;
}): Promise<PostExtraResult> {
  return callRpc<PostExtraResult>("post_extra_charge", {
    p_reservation_id: input.reservationId,
    p_service_id: input.serviceId,
    p_name: input.name,
    p_category: input.category,
    p_quantity: input.quantity,
    p_unit_price: input.unitPrice,
    p_reason: input.reason,
    p_request_id: input.requestId,
  });
}

export async function voidExtraCharge(chargeId: string, reason: string) {
  return callRpc<{ changed: boolean }>("void_extra_charge", { p_charge_id: chargeId, p_reason: reason });
}

const EXTRA_COLUMNS =
  "id, description, amount, created_at, business_date, kind, category, quantity, unit_price, list_price, price_override, price_reason, after_checkout, created_by, created_by_name, voided_at, voided_by_name, void_reason";

export function chargeFromRow(r: Rec): ChargeRow {
  const kind = str(r["kind"]);
  return {
    id: String(r["id"]),
    description: String(r["description"] ?? ""),
    amount: num(r["amount"]),
    createdAt: String(r["created_at"] ?? ""),
    businessDate: str(r["business_date"]),
    kind: kind === "extra" || kind === "extra_void" ? kind : null,
    category: str(r["category"]),
    quantity: numOrNull(r["quantity"]),
    unitPrice: numOrNull(r["unit_price"]),
    listPrice: numOrNull(r["list_price"]),
    priceOverride: r["price_override"] === true,
    priceReason: str(r["price_reason"]),
    afterCheckout: r["after_checkout"] === true,
    createdBy: str(r["created_by"]),
    createdByName: str(r["created_by_name"]),
    voidedAt: str(r["voided_at"]),
    voidedByName: str(r["voided_by_name"]),
    voidReason: str(r["void_reason"]),
  };
}

/** Every charge on the booking's bill(s). Before the extras script is applied, room charges only. */
export async function getBillCharges(reservationId: string): Promise<ChargeRow[]> {
  const full = await supabase.from("folios").select(`charges(${EXTRA_COLUMNS})`).eq("reservation_id", reservationId);
  let rows: Rec[];
  if (full.error) {
    if (!notApplied(full.error) && full.error.code !== "PGRST100") throw full.error;
    const basic = await supabase.from("folios").select("charges(id, description, amount, created_at)").eq("reservation_id", reservationId);
    if (basic.error) throw basic.error;
    rows = (basic.data ?? []) as Rec[];
  } else rows = (full.data ?? []) as Rec[];
  return rows.flatMap((f) => (Array.isArray(f["charges"]) ? (f["charges"] as Rec[]) : [])).map(chargeFromRow);
}
