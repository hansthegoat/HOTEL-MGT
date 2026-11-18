import { supabase } from "../supabase";

/**
 * Who still owes money: guests in the house, and guests who have left, whose booking balance is above zero.
 * Read-only. Owner, manager and finance (the screen is theirs; the rows are readable under the existing policies).
 */
export interface OwingRow {
  reservationId: string;
  guest: string;
  phone: string | null;
  room: string;
  status: "checked_in" | "checked_out";
  /** Cedis still owed now. */
  owed: number;
  checkIn: string;
  checkOut: string;
  checkedOutAt: string | null;
  reason: string | null;
  note: string | null;
}

type Rec = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const one = (v: unknown): Rec => (Array.isArray(v) ? ((v[0] as Rec) ?? {}) : ((v as Rec) ?? {}));

export async function getOutstanding(): Promise<OwingRow[]> {
  const { data, error } = await supabase
    .from("reservations")
    .select(
      "id, status, balance, check_in, check_out, checked_out_at, checkout_balance_reason, checkout_balance_note, guest:guests(full_name, phone), unit:units(name)",
    )
    .in("status", ["checked_in", "checked_out"])
    .gt("balance", 0)
    .limit(500);
  if (error) throw error;
  return ((data ?? []) as Rec[]).map((r) => ({
    reservationId: String(r["id"]),
    guest: str(one(r["guest"])["full_name"]) ?? "A guest",
    phone: str(one(r["guest"])["phone"]),
    room: str(one(r["unit"])["name"]) ?? "a room",
    status: r["status"] === "checked_in" ? "checked_in" : "checked_out",
    owed: Number(r["balance"] ?? 0),
    checkIn: String(r["check_in"]),
    checkOut: String(r["check_out"]),
    checkedOutAt: str(r["checked_out_at"]),
    reason: str(r["checkout_balance_reason"]),
    note: str(r["checkout_balance_note"]),
  }));
}
