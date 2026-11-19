import { supabase } from "../supabase";
import { callRpc } from "./rpc";

/**
 * Guest ID (docs/database/phase4_guest_id.sql). The browser only ever reads the masked number; the full
 * number comes from reveal_guest_id(), which writes who looked to the audit log.
 */

type Rec = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

export interface GuestIdOnFile {
  guestId: string;
  idType: string;
  idMasked: string;
  nationality: string;
  address: string | null;
}

/** The ID on file for a guest, or null (none yet, script not applied, or this role may not read it). */
export async function getGuestIdentity(guestId: string): Promise<GuestIdOnFile | null> {
  const { data, error } = await supabase
    .from("guest_identity")
    .select("guest_id, id_type, id_masked, nationality, address")
    .eq("guest_id", guestId)
    .maybeSingle();
  if (error || !data) return null;
  const r = data as Rec;
  return {
    guestId: String(r["guest_id"]),
    idType: String(r["id_type"]),
    idMasked: String(r["id_masked"]),
    nationality: String(r["nationality"] ?? ""),
    address: str(r["address"]),
  };
}

/** The full number, for an allowed role. Always audited on the server. */
export async function revealGuestId(guestId: string): Promise<{ idType: string; idNumber: string }> {
  const r = await callRpc<Rec>("reveal_guest_id", { p_guest_id: guestId });
  return { idType: String(r["id_type"]), idNumber: String(r["id_number"]) };
}

export interface RegisterRow {
  reservationId: string;
  guestId: string;
  guestName: string;
  phone: string | null;
  address: string | null;
  nationality: string | null;
  idType: string | null;
  idNumber: string | null;
  unitName: string | null;
  arrival: string;
  departure: string;
  checkedInAt: string;
  checkedInBy: string | null;
  noIdReason: string | null;
  checkedOut: boolean;
}

/** Check-ins in a date range (owner/manager). full = true returns full ID numbers and is audited. */
export async function getGuestRegister(from: string, to: string, full: boolean): Promise<RegisterRow[]> {
  const rows = await callRpc<Rec[]>("guest_register_report", { p_from: from, p_to: to, p_full: full });
  return (rows ?? []).map((r) => ({
    reservationId: String(r["reservation_id"]),
    guestId: String(r["guest_id"]),
    guestName: String(r["guest_name"] ?? ""),
    phone: str(r["phone"]),
    address: str(r["address"]),
    nationality: str(r["nationality"]),
    idType: str(r["id_type"]),
    idNumber: str(r["id_number"]),
    unitName: str(r["unit_name"]),
    arrival: String(r["arrival"]),
    departure: String(r["departure"]),
    checkedInAt: String(r["checked_in_at"]),
    checkedInBy: str(r["checked_in_by_name"]),
    noIdReason: str(r["no_id_reason"]),
    checkedOut: r["checked_out"] === true,
  }));
}
