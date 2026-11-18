import { supabase } from "../supabase";
import { callRpc, isMissingFunction, NeedsDatabaseUpdateError } from "./rpc";

/** A room as the owner describes it. Status, keys and blocks live in the operations snapshot. */
export interface Room {
  id: string;
  name: string;
  type: string;
  /** Nightly rate in cedis; null in the database means "not set". */
  rate: number | null;
  floor: number;
  capacity: number;
  beds: string;
  description: string;
  /** Short keys such as "wifi" (see room-form.ts). */
  amenities: string[];
  sortOrder: number;
  /** false = retired: kept for history, never booked, shown under "Not in use". */
  active: boolean;
  retiredReason: string;
}

export interface RoomInput {
  name: string;
  type: string;
  rate: number;
  floor: number;
  capacity: number;
  beds: string;
  description: string;
  amenities: string[];
}

export const roomsKey = ["rooms"] as const;

export const ROOMS_NOT_ON_MESSAGE = "Adding and editing rooms is not switched on yet. Ask the owner to apply the latest database changes.";

type Row = Record<string, unknown>;

export function roomFromRow(u: Row): Room {
  return {
    id: String(u["id"]),
    name: String(u["name"] ?? ""),
    type: String(u["type"] ?? ""),
    rate: u["rate"] == null ? null : Number(u["rate"]),
    floor: Number(u["floor"] ?? 1),
    capacity: Number(u["capacity"] ?? 2),
    beds: typeof u["beds"] === "string" ? u["beds"] : "",
    description: typeof u["description"] === "string" ? u["description"] : "",
    amenities: Array.isArray(u["amenities"]) ? (u["amenities"] as unknown[]).map(String) : [],
    sortOrder: Number(u["sort_order"] ?? 0),
    // The column is missing until phase3_rooms.sql runs: every room then counts as in use.
    active: u["active"] !== false,
    retiredReason: typeof u["retired_reason"] === "string" ? u["retired_reason"] : "",
  };
}

/** Active rooms first, then by the owner's order, then by name. */
export function sortRooms(rooms: Room[]): Room[] {
  return [...rooms].sort(
    (a, b) =>
      Number(b.active) - Number(a.active) ||
      a.sortOrder - b.sortOrder ||
      a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
}

export async function getRooms(): Promise<Room[]> {
  const { data, error } = await supabase.from("units").select("*");
  if (error) throw error;
  return sortRooms((data ?? []).map((r) => roomFromRow(r as Row)));
}

const args = (i: RoomInput) => ({
  p_name: i.name.trim(),
  p_type: i.type.trim(),
  p_rate: i.rate,
  p_floor: i.floor,
  p_capacity: i.capacity,
  p_beds: i.beds.trim() || null,
  p_description: i.description.trim() || null,
  p_amenities: i.amenities,
});

export function createRoom(input: RoomInput) {
  return callRpc<{ unit_id: string; name: string; created: boolean }>("create_unit", args(input));
}

export function updateRoom(id: string, input: RoomInput) {
  return callRpc<{ unit_id: string; changed: boolean; old_rate: number | null; new_rate: number }>("update_unit", {
    p_id: id,
    ...args(input),
  });
}

/** Retiring needs a reason. Nothing is deleted. */
export function setRoomActive(id: string, active: boolean, reason?: string) {
  return callRpc<{ unit_id: string; active: boolean; changed: boolean }>("set_unit_active", {
    p_id: id,
    p_active: active,
    p_reason: reason?.trim() || null,
  });
}

/** True when the error means phase3_rooms.sql has not been applied. */
export const roomsNotSwitchedOn = (e: unknown) =>
  e instanceof NeedsDatabaseUpdateError || isMissingFunction(e as { code?: string });

/** The sentence to show for a failed room save. */
export function roomErrorMessage(e: unknown, fallback: (e: unknown) => string): string {
  return roomsNotSwitchedOn(e) ? ROOMS_NOT_ON_MESSAGE : fallback(e);
}
