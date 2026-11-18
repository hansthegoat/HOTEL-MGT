import { formatCedis } from "@/lib/utils";

/* ------------------------------------------------------------------ inn details */

/** The inn's own details. The single source for receipts and emails (stored on the properties table). */
export interface InnDetails {
  id: string;
  name: string;
  descriptor: string;
  phones: string[];
  email: string;
  address: string;
  /** "14:00", or "" when not set. */
  checkIn: string;
  checkOut: string;
}

export interface InnDraft {
  name: string;
  descriptor: string;
  /** Always four boxes on screen; blanks are dropped when saving. */
  phones: string[];
  email: string;
  address: string;
  checkIn: string;
  checkOut: string;
}

export const INN_LIMITS = { name: 80, descriptor: 120, address: 300, email: 120, phones: 4 } as const;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^\+?[0-9 ]{9,20}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** "14:00:00" (Postgres time) -> "14:00"; anything else -> "". */
export function timeFromDb(v: unknown): string {
  if (typeof v !== "string") return "";
  const m = /^(\d{2}):(\d{2})/.exec(v);
  return m ? `${m[1]}:${m[2]}` : "";
}

export function innFromRow(r: Record<string, unknown>): InnDetails {
  const str = (k: string) => (typeof r[k] === "string" ? (r[k] as string) : "");
  return {
    id: String(r["id"] ?? ""),
    name: str("name"),
    descriptor: str("descriptor"),
    phones: Array.isArray(r["phones"]) ? (r["phones"] as unknown[]).map(String).filter(Boolean) : [],
    email: str("email"),
    address: str("address"),
    checkIn: timeFromDb(r["check_in_time"]),
    checkOut: timeFromDb(r["check_out_time"]),
  };
}

export function draftFromInn(i: InnDetails): InnDraft {
  const phones = [...i.phones];
  while (phones.length < INN_LIMITS.phones) phones.push("");
  return { ...i, phones: phones.slice(0, INN_LIMITS.phones) };
}

/** Trimmed, blanks and repeats dropped, in the order typed. */
export function cleanPhones(phones: readonly string[]): string[] {
  const out: string[] = [];
  for (const p of phones) {
    const t = p.trim();
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

export type InnErrors = Partial<Record<"name" | "descriptor" | "phones" | "email" | "address" | "times", string>>;

/** Mirrors set_inn_details in phase4_settings.sql so people see the problem before saving. */
export function validateInn(d: InnDraft): InnErrors {
  const e: InnErrors = {};
  const name = d.name.trim();
  if (!name) e.name = "Give the inn a name";
  else if (name.length > INN_LIMITS.name) e.name = `${INN_LIMITS.name} letters at most`;
  if (d.descriptor.trim().length > INN_LIMITS.descriptor) e.descriptor = `${INN_LIMITS.descriptor} letters at most`;
  const bad = cleanPhones(d.phones).find((p) => !PHONE.test(p) || p.replace(/\D/g, "").length < 9);
  if (bad) e.phones = `"${bad}" does not look right. Use digits only, like 0543471797`;
  const email = d.email.trim();
  if (email && (!EMAIL.test(email) || email.length > INN_LIMITS.email)) e.email = "This email address does not look right";
  if (d.address.trim().length > INN_LIMITS.address) e.address = `${INN_LIMITS.address} letters at most`;
  const inSet = d.checkIn !== "";
  const outSet = d.checkOut !== "";
  if (inSet !== outSet) e.times = "Give both times, or neither";
  else if ((inSet && !TIME.test(d.checkIn)) || (outSet && !TIME.test(d.checkOut))) e.times = "Use a time like 14:00";
  return e;
}

/** What the database function receives. */
export function innArgs(d: InnDraft) {
  return {
    p_name: d.name.trim(),
    p_descriptor: d.descriptor.trim() || null,
    p_phones: cleanPhones(d.phones),
    p_email: d.email.trim().toLowerCase() || null,
    p_address: d.address.trim() || null,
    p_check_in: d.checkIn || null,
    p_check_out: d.checkOut || null,
  };
}

/** One line per field that changed, for the read-back before saving. Empty = nothing to save. */
export function innChanges(before: InnDetails, d: InnDraft): { label: string; from: string; to: string }[] {
  const a = innArgs(d);
  const word = (v: string | null | undefined) => (v && v.trim() ? v.trim() : "Not set");
  const rows: { label: string; from: string; to: string }[] = [];
  const add = (label: string, from: string, to: string) => {
    if (from !== to) rows.push({ label, from, to });
  };
  add("Name", word(before.name), word(a.p_name));
  add("Short description", word(before.descriptor), word(a.p_descriptor));
  add("Phone numbers", before.phones.length ? before.phones.join(", ") : "Not set", a.p_phones.length ? a.p_phones.join(", ") : "Not set");
  add("Email", word(before.email.toLowerCase()), word(a.p_email));
  add("Address", word(before.address), word(a.p_address));
  add("Check-in from", word(before.checkIn), word(a.p_check_in));
  add("Check-out by", word(before.checkOut), word(a.p_check_out));
  return rows;
}

/* ------------------------------------------------------------------ room prices */

export interface PriceRoom {
  name: string;
  type: string;
  rate: number | null;
  active: boolean;
}

/** One kind of room and what it costs a night. Rooms of one kind can differ (set one by one on the Rooms screen). */
export interface PriceGroup {
  type: string;
  rooms: string[];
  min: number | null;
  max: number | null;
}

export const isMixed = (g: PriceGroup) => g.min !== g.max;

/** Rooms in use, grouped by kind (trimmed, as the database matches it), cheapest kind first. */
export function groupRoomPrices(rooms: readonly PriceRoom[]): PriceGroup[] {
  const map = new Map<string, PriceGroup>();
  for (const r of rooms) {
    if (!r.active) continue;
    const type = r.type.trim() || "Room";
    const g = map.get(type) ?? { type, rooms: [], min: null, max: null };
    g.rooms.push(r.name);
    if (r.rate != null) {
      g.min = g.min == null ? r.rate : Math.min(g.min, r.rate);
      g.max = g.max == null ? r.rate : Math.max(g.max, r.rate);
    }
    map.set(type, g);
  }
  return [...map.values()]
    .map((g) => ({ ...g, rooms: [...g.rooms].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) }))
    .sort((a, b) => (a.min ?? Infinity) - (b.min ?? Infinity) || a.type.localeCompare(b.type));
}

/** "GH₵ 160", "GH₵ 150 to GH₵ 200", or "Not set". */
export function priceWord(g: Pick<PriceGroup, "min" | "max">): string {
  if (g.min == null || g.max == null) return "Not set";
  return g.min === g.max ? formatCedis(g.min) : `${formatCedis(g.min)} to ${formatCedis(g.max)}`;
}

const roomsWord = (n: number) => (n === 1 ? "1 room" : `${n} rooms`);

/**
 * The sentence read back before a price changes, or null when nothing would change.
 * "Change Deluxe Room from GH₵ 160 to GH₵ 180 a night, from tonight (3 rooms)."
 */
export function priceReadback(g: PriceGroup, newRate: number | null): string | null {
  if (newRate == null || newRate <= 0) return null;
  if (g.min === newRate && g.max === newRate) return null;
  const from = isMixed(g) ? `(now ${priceWord(g)})` : `from ${priceWord(g)}`;
  return `Change ${g.type} ${from} to ${formatCedis(newRate)} a night, from tonight (${roomsWord(g.rooms.length)}).`;
}

/** "450", "450.50", "GH₵ 1,250" -> number; anything else, zero or above the limit -> an error sentence. */
export function checkPrice(text: string): { rate: number } | { error: string } {
  const cleaned = text.replace(/GH₵|GHS|,|\s/gi, "");
  if (!cleaned) return { error: "Type the price for one night" };
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return { error: "Use numbers only, like 180 or 180.50" };
  const rate = Number(cleaned);
  if (rate <= 0) return { error: "The price must be more than 0" };
  if (rate > 100000) return { error: "That price looks too high. Check the amount" };
  return { rate };
}
