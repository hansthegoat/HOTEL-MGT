import { supabase } from "../supabase";
import { callRpc } from "./rpc";
import { innArgs, innFromRow, type InnDetails, type InnDraft } from "@/features/settings/settings-logic";

/**
 * The inn's details (name, short description, phones, email, address, check-in and check-out times), stored on the
 * properties table. This is the one place receipts and emails should read them from. Any active staff member can read;
 * only the owner can change them, through set_inn_details (phase4_settings.sql).
 */
export const innKey = ["inn-details"] as const;

export async function getInnDetails(): Promise<InnDetails> {
  const { data, error } = await supabase.from("properties").select("*").order("created_at").limit(1).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("The inn record was not found. Ask the owner to check the database.");
  return innFromRow(data as Record<string, unknown>);
}

export function saveInnDetails(d: InnDraft) {
  return callRpc<{ property_id: string; changed: boolean }>("set_inn_details", innArgs(d));
}

/**
 * Sets the nightly price of every room in use of one kind. Owner or manager. When the rooms all had one price, pass it
 * as `expected`: if someone changed it meanwhile the database refuses and nothing is saved. Audited per room.
 */
export function setRoomTypeRate(type: string, rate: number, expected: number | null) {
  return callRpc<{ type: string; rooms: number; changed: boolean; old_min: number; old_max: number; new_rate: number }>(
    "set_room_type_rate",
    { p_type: type, p_rate: rate, p_expected_rate: expected },
  );
}
