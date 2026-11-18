import { formatCedis } from "@/lib/utils";
import type { Room, RoomInput } from "@/lib/api/units";

/** What a guest can be promised. Keys are stored in the database; words are shown to people. */
export const AMENITIES = [
  { key: "wifi", label: "Wi-Fi" },
  { key: "ac", label: "Air conditioning" },
  { key: "fan", label: "Fan" },
  { key: "tv", label: "TV" },
  { key: "fridge", label: "Fridge" },
  { key: "hot_water", label: "Hot water" },
  { key: "desk", label: "Desk" },
  { key: "balcony", label: "Balcony" },
  { key: "kitchenette", label: "Kitchenette" },
  { key: "wardrobe", label: "Wardrobe" },
  { key: "parking", label: "Parking" },
  { key: "breakfast", label: "Breakfast" },
] as const;

export const amenityLabel = (key: string) =>
  AMENITIES.find((a) => a.key === key)?.label ?? key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Offered as quick picks when a room type has not been used yet. */
export const SUGGESTED_TYPES = ["Standard Room", "Deluxe Room", "Executive Room", "Apartment"];

export const LIMITS = { name: 60, type: 40, beds: 80, description: 1000, maxRate: 100000 } as const;

export interface RoomDraft {
  name: string;
  type: string;
  /** What the person typed; turned into a number by parseRate. */
  rate: string;
  floor: number;
  capacity: number;
  beds: string;
  description: string;
  amenities: string[];
}

export const emptyDraft = (type = ""): RoomDraft => ({
  name: "",
  type,
  rate: "",
  floor: 1,
  capacity: 2,
  beds: "",
  description: "",
  amenities: [],
});

export const draftFromRoom = (r: Room): RoomDraft => ({
  name: r.name,
  type: r.type,
  rate: r.rate == null ? "" : String(r.rate),
  floor: r.floor,
  capacity: r.capacity,
  beds: r.beds,
  description: r.description,
  amenities: [...r.amenities],
});

/** "450", "450.50", "GH₵ 1,250" -> number. Anything else -> null. */
export function parseRate(text: string): number | null {
  const cleaned = text.replace(/GH₵|GHS|,|\s/gi, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Number(cleaned);
}

export type DraftErrors = Partial<Record<"name" | "type" | "rate" | "floor" | "capacity" | "beds" | "description", string>>;

const norm = (s: string) => s.trim().toLowerCase();

/** The same rules the database enforces, so the person hears about a problem before saving. */
export function validateDraft(
  d: RoomDraft,
  others: { id: string; name: string }[],
  editingId?: string,
): DraftErrors {
  const e: DraftErrors = {};
  const name = d.name.trim();
  if (!name) e.name = "Give the room a name, like Room 101.";
  else if (name.length > LIMITS.name) e.name = `Keep the name under ${LIMITS.name} letters.`;
  else if (others.some((o) => o.id !== editingId && norm(o.name) === norm(name))) e.name = `There is already a room called "${name}".`;

  if (!d.type.trim()) e.type = "Choose the kind of room, or type a new one.";
  else if (d.type.trim().length > LIMITS.type) e.type = `Keep the type under ${LIMITS.type} letters.`;

  const rate = parseRate(d.rate);
  if (!d.rate.trim()) e.rate = "Enter what one night costs.";
  else if (rate == null) e.rate = "Use numbers only, like 450.";
  else if (rate <= 0) e.rate = "The nightly rate must be more than 0.";
  else if (rate > LIMITS.maxRate) e.rate = "That looks too high. Check the amount.";

  if (!Number.isInteger(d.floor) || d.floor < -5 || d.floor > 100) e.floor = "Floor must be between -5 and 100.";
  if (!Number.isInteger(d.capacity) || d.capacity < 1 || d.capacity > 20) e.capacity = "A room sleeps 1 to 20 people.";
  if (d.beds.length > LIMITS.beds) e.beds = `Keep this under ${LIMITS.beds} letters.`;
  if (d.description.length > LIMITS.description) e.description = `Keep this under ${LIMITS.description} letters.`;
  return e;
}

export const hasErrors = (e: object) => Object.keys(e).length > 0;

export function inputFromDraft(d: RoomDraft): RoomInput {
  return {
    name: d.name.trim(),
    type: d.type.trim(),
    rate: parseRate(d.rate) ?? 0,
    floor: d.floor,
    capacity: d.capacity,
    beds: d.beds.trim(),
    description: d.description.trim(),
    amenities: [...d.amenities].sort(),
  };
}

/** True when the form differs from where it started (drives the unsaved-changes guard). */
export function isDirty(a: RoomDraft, b: RoomDraft): boolean {
  const x = inputFromDraft(a);
  const y = inputFromDraft(b);
  return (
    JSON.stringify(x) !== JSON.stringify(y) || a.rate.trim() !== b.rate.trim()
  );
}

/**
 * The sentence read back before a rate change is saved, or null when the rate is not changing.
 * Posted charges never change: only nights the night audit has not yet posted use the new rate.
 */
export function rateReadback(roomName: string, oldRate: number | null, newRate: number | null): string | null {
  if (newRate == null || oldRate === newRate) return null;
  const from = oldRate == null ? "not set" : formatCedis(oldRate);
  return `${roomName.trim() || "This room"} rate ${from} \u2192 ${formatCedis(newRate)} from tonight's audit. Save?`;
}

/* ------------------------------------------------------------ quick add several rooms */

export interface QuickRow {
  key: string;
  name: string;
  type: string;
  rate: string;
}

export type QuickRowErrors = Partial<Record<"name" | "type" | "rate", string>>;

export const isBlankRow = (r: QuickRow) => !r.name.trim() && !r.rate.trim();

/** Rows with nothing typed are skipped. Errors are by row key. */
export function validateQuickRows(
  rows: QuickRow[],
  existing: { id: string; name: string }[],
): Record<string, QuickRowErrors> {
  const out: Record<string, QuickRowErrors> = {};
  const seen = new Set<string>();
  for (const r of rows) {
    if (isBlankRow(r)) continue;
    const e: QuickRowErrors = {};
    const name = r.name.trim();
    if (!name) e.name = "Give the room a name.";
    else if (name.length > LIMITS.name) e.name = "Name is too long.";
    else if (existing.some((o) => norm(o.name) === norm(name))) e.name = "That room already exists.";
    else if (seen.has(norm(name))) e.name = "Typed twice on this screen.";
    seen.add(norm(name));
    if (!r.type.trim()) e.type = "Choose a type.";
    const rate = parseRate(r.rate);
    if (!r.rate.trim()) e.rate = "Enter the rate.";
    else if (rate == null || rate <= 0 || rate > LIMITS.maxRate) e.rate = "Check the rate.";
    if (Object.keys(e).length) out[r.key] = e;
  }
  return out;
}

/** "Room 201" -> 2, "Room 12" -> null, "Apartment A" -> null. A guess the owner can fix on the edit screen. */
export function guessFloor(name: string): number | null {
  const m = /(\d)\d\d\b/.exec(name);
  return m ? Number(m[1]) : null;
}

export const quickRowInput = (r: QuickRow, defaults: { floor: number; capacity: number }): RoomInput => ({
  name: r.name.trim(),
  type: r.type.trim(),
  rate: parseRate(r.rate) ?? 0,
  floor: guessFloor(r.name) ?? defaults.floor,
  capacity: defaults.capacity,
  beds: "",
  description: "",
  amenities: [],
});

/** Only the owner and managers add or change rooms. The database enforces this too. */
export const canEditRooms = (roles: readonly string[]) => roles.some((r) => r === "Owner" || r === "Manager");
