import { formatCedis } from "@/lib/utils";
import type { Role } from "@/lib/operations";

/** Plain categories for the price list. Matches the check in docs/database/phase4_extras.sql. */
export const EXTRA_CATEGORIES = [
  { value: "food", label: "Food" },
  { value: "drinks", label: "Drinks" },
  { value: "laundry", label: "Laundry" },
  { value: "late_checkout", label: "Late check-out" },
  { value: "airport_pickup", label: "Airport pickup" },
  { value: "damage", label: "Damage" },
  { value: "other", label: "Other" },
] as const;
export type ExtraCategory = (typeof EXTRA_CATEGORIES)[number]["value"];
export const categoryLabel = (c: string | null | undefined) => EXTRA_CATEGORIES.find((x) => x.value === c)?.label ?? "Other";

export const MAX_QUANTITY = 50;
export const MAX_PRICE = 50_000;
export const REASON_MIN = 5;

export interface Service {
  id: string;
  name: string;
  category: ExtraCategory;
  price: number;
  active: boolean;
}

/** One charge row as the bill needs it. Room charges have kind null. */
export interface ChargeRow {
  id: string;
  description: string;
  amount: number;
  createdAt: string;
  businessDate: string | null;
  kind: "extra" | "extra_void" | null;
  category: string | null;
  quantity: number | null;
  unitPrice: number | null;
  listPrice: number | null;
  priceOverride: boolean;
  priceReason: string | null;
  afterCheckout: boolean;
  createdBy: string | null;
  createdByName: string | null;
  voidedAt: string | null;
  voidedByName: string | null;
  voidReason: string | null;
}

export interface Bill {
  /** Room nights and any other non-extra charge (old up-front charges and their reversals included). */
  rooms: ChargeRow[];
  /** Extras, voided ones included (shown struck through). The matching negative void lines are left out. */
  extras: ChargeRow[];
  roomTotal: number;
  /** Extras that still count (voided ones do not). */
  extrasTotal: number;
  /** roomTotal + extrasTotal. Equals the sum of every charge row, because each void line cancels its extra. */
  charged: number;
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** Splits a folio's charges into room nights and extras, with totals. */
export function summariseBill(charges: readonly ChargeRow[]): Bill {
  const rooms = charges.filter((c) => c.kind !== "extra" && c.kind !== "extra_void");
  const extras = charges.filter((c) => c.kind === "extra");
  const byDate = (a: ChargeRow, b: ChargeRow) =>
    (a.businessDate ?? a.createdAt).localeCompare(b.businessDate ?? b.createdAt) || a.createdAt.localeCompare(b.createdAt);
  const roomTotal = cents(rooms.reduce((s, c) => s + c.amount, 0));
  const extrasTotal = cents(extras.filter((c) => !c.voidedAt).reduce((s, c) => s + c.amount, 0));
  return { rooms: [...rooms].sort(byDate), extras: [...extras].sort(byDate), roomTotal, extrasTotal, charged: cents(roomTotal + extrasTotal) };
}

export interface ExtraDraft {
  /** null for a custom "Other" line. */
  service: Service | null;
  name: string;
  quantity: number;
  unitPrice: number;
  reason: string;
}

export const clampQuantity = (n: number) => Math.min(MAX_QUANTITY, Math.max(1, Math.round(n) || 1));

/** A price different from the list, or a custom line, needs a reason and is flagged to the owner. */
export const isPriceOverride = (d: Pick<ExtraDraft, "service" | "unitPrice">) => !d.service || cents(d.unitPrice) !== cents(d.service.price);

export const draftAmount = (d: Pick<ExtraDraft, "quantity" | "unitPrice">) => cents(d.quantity * d.unitPrice);

export const draftName = (d: Pick<ExtraDraft, "service" | "name">) => (d.service ? d.service.name : d.name.trim());

/** What is wrong with the draft, in plain words, or null when it can be saved. */
export function draftProblem(d: ExtraDraft, afterCheckout = false): string | null {
  const name = draftName(d);
  if (name.length < 2) return "Say what the extra is.";
  if (name.length > 60) return "Keep the name short (60 letters at most).";
  if (!Number.isInteger(d.quantity) || d.quantity < 1 || d.quantity > MAX_QUANTITY) return `The number must be between 1 and ${MAX_QUANTITY}.`;
  if (!(d.unitPrice > 0) || d.unitPrice > MAX_PRICE) return "Type a price more than GH₵ 0.";
  const needsReason = isPriceOverride(d) || afterCheckout;
  if (needsReason && d.reason.trim().length < REASON_MIN)
    return afterCheckout
      ? "Say why this is added after check-out."
      : d.service
        ? "Say why the price is different from the list."
        : "Say why this extra is not on the price list.";
  return null;
}

const roomWords = (room: string) => (/^room\b/i.test(room) ? room : `Room ${room}`);

/** The read-back: "Add 2 × Bottled water, GH₵ 20, to Room 201 — Akosua Mensah" */
export function readBack(d: ExtraDraft, room: string, guest: string): string {
  return `Add ${d.quantity} × ${draftName(d)}, ${formatCedis(draftAmount(d))}, to ${roomWords(room)} — ${guest}`;
}

/** Status words from getReservations ("Checked In", "Checked Out"). */
export type StayStatus = string;

/** Who may add an extra now: front office while staying; after check-out only an owner or manager. */
export function canAddExtra(roles: readonly Role[], status: StayStatus): boolean {
  const front = roles.some((r) => r === "Owner" || r === "Manager" || r === "Reception");
  const manager = roles.some((r) => r === "Owner" || r === "Manager");
  if (status === "Checked In") return front;
  if (status === "Checked Out") return manager;
  return false;
}

/** Who may void this extra: an owner or manager who did not add it (two-person rule). */
export function canVoidExtra(roles: readonly Role[], userId: string, charge: Pick<ChargeRow, "kind" | "voidedAt" | "createdBy">): boolean {
  if (charge.kind !== "extra" || charge.voidedAt) return false;
  if (!roles.some((r) => r === "Owner" || r === "Manager")) return false;
  return charge.createdBy !== userId;
}
