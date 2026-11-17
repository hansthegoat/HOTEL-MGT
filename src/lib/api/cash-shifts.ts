import { supabase } from "../supabase";
import { friendlyError } from "../errors";
import { callRpc, NeedsDatabaseUpdateError } from "./rpc";

/**
 * Cash shifts with a blind count. The browser only ever sends what the person counted; the
 * server works out what the drawer should hold, after the count is saved (see
 * docs/database/phase3_cash_shifts.sql). Nothing here can read the expected amount of an open shift.
 * Mutations are never retried automatically: the screens call these with retry: 0.
 */

export type CashShiftStatus = "open" | "closed" | "reviewed";

export interface CashShift {
  id: string;
  openedBy: string;
  openedByName: string;
  openingFloat: number;
  openedAt: string;
  closedAt: string | null;
  counted: number | null;
  expected: number | null;
  /** counted minus expected: negative is SHORT, positive is OVER. */
  difference: number | null;
  needsAttention: boolean;
  status: CashShiftStatus;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
}

/** What the person sees while their shift is open: no expected amount, only a count. */
export interface MyCashShift {
  id: string;
  openedAt: string;
  openingFloat: number;
  cashPaymentsCount: number;
}

export interface CloseResult {
  id: string;
  closedAt: string;
  openingFloat: number;
  counted: number;
  expected: number;
  difference: number;
  needsAttention: boolean;
}

export interface ShiftPayment {
  id: string;
  amount: number;
  status: string;
  reference: string | null;
  createdAt: string;
}

/** A database row or function result: every field is optional and unchecked until mapped. */
interface Row {
  id?: unknown;
  opened_by?: unknown;
  opened_by_name?: unknown;
  opening_float?: unknown;
  opened_at?: unknown;
  closed_at?: unknown;
  counted_amount?: unknown;
  expected_amount?: unknown;
  difference?: unknown;
  needs_attention?: unknown;
  status?: unknown;
  reviewed_by_name?: unknown;
  reviewed_at?: unknown;
  review_note?: unknown;
  cash_payments_count?: unknown;
}
const num = (v: unknown): number => Number(v ?? 0);
const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);

export function mapShift(r: Row): CashShift {
  return {
    id: String(r.id),
    openedBy: String(r.opened_by),
    openedByName: str(r.opened_by_name) ?? "Unknown",
    openingFloat: num(r.opening_float),
    openedAt: String(r.opened_at),
    closedAt: str(r.closed_at),
    counted: numOrNull(r.counted_amount),
    expected: numOrNull(r.expected_amount),
    difference: numOrNull(r.difference),
    needsAttention: r.needs_attention === true,
    status: (r.status as CashShiftStatus) ?? "open",
    reviewedByName: str(r.reviewed_by_name),
    reviewedAt: str(r.reviewed_at),
    reviewNote: str(r.review_note),
  };
}

/** PostgREST says PGRST205, Postgres 42P01, when the table is not there (script not applied). */
export const isMissingTable = (e: { code?: string } | null | undefined) =>
  e?.code === "PGRST205" || e?.code === "42P01";

/** True when the database script has not been applied yet. */
export const cashShiftsNotSwitchedOn = (err: unknown): boolean => err instanceof NeedsDatabaseUpdateError;

export const NOT_SWITCHED_ON_MESSAGE = "Cash shifts are not switched on yet. The owner needs to turn them on first.";

/** One plain sentence for any cash-shift error. */
export function cashShiftError(err: unknown): string {
  return cashShiftsNotSwitchedOn(err) ? NOT_SWITCHED_ON_MESSAGE : friendlyError(err);
}

/** Mirrors cash_difference_threshold() in the database script: the owner has not decided this number yet. */
export const CASH_DIFFERENCE_THRESHOLD = 10;

/** Maps the rows of a cash_shifts query, turning a missing table into NeedsDatabaseUpdateError. */
export function readShiftRows(result: { data: Row[] | null; error: { code?: string } | null }): CashShift[] {
  if (result.error) {
    if (isMissingTable(result.error)) throw new NeedsDatabaseUpdateError("cash_shifts");
    throw result.error;
  }
  return (result.data ?? []).map(mapShift);
}

/** The signed-in person's open shift, or null. Never includes the expected amount. */
export async function getMyCashShift(): Promise<MyCashShift | null> {
  const r = await callRpc<Row | null>("my_cash_shift", {});
  if (!r) return null;
  return {
    id: String(r.id),
    openedAt: String(r.opened_at),
    openingFloat: num(r.opening_float),
    cashPaymentsCount: num(r.cash_payments_count),
  };
}

/** Their most recent finished shift, so the result is still there after a refresh. */
export async function getMyLastShift(staffId: string): Promise<CashShift | null> {
  const res = await supabase
    .from("cash_shifts")
    .select("*")
    .eq("opened_by", staffId)
    .neq("status", "open")
    .order("closed_at", { ascending: false })
    .limit(1);
  return readShiftRows(res as never)[0] ?? null;
}

export async function openCashShift(openingFloat: number): Promise<{ id: string; openedAt: string }> {
  const r = await callRpc<Row>("open_cash_shift", { p_float: openingFloat });
  return { id: String(r.id), openedAt: String(r.opened_at) };
}

/** Blind close: sends only the counted total. The result carries the expected amount for the first time. */
export async function closeCashShift(counted: number): Promise<CloseResult> {
  const r = await callRpc<Row>("close_cash_shift", { p_counted: counted });
  return {
    id: String(r.id),
    closedAt: String(r.closed_at),
    openingFloat: num(r.opening_float),
    counted: num(r.counted_amount),
    expected: num(r.expected_amount),
    difference: num(r.difference),
    needsAttention: r.needs_attention === true,
  };
}

/** Owner, manager and finance: every shift, newest first. */
export async function getCashShifts(): Promise<CashShift[]> {
  const res = await supabase.from("cash_shifts").select("*").order("opened_at", { ascending: false }).limit(200);
  return readShiftRows(res as never);
}

export async function getShiftPayments(shiftId: string): Promise<ShiftPayment[]> {
  const { data, error } = await supabase
    .from("payments")
    .select("id, amount, status, reference, created_at")
    .eq("cash_shift_id", shiftId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((p) => ({
    id: String(p.id),
    amount: num(p.amount),
    status: String(p.status),
    reference: p.reference ?? null,
    createdAt: String(p.created_at),
  }));
}

export async function reviewCashShift(id: string, note: string): Promise<void> {
  await callRpc("review_cash_shift", { p_id: id, p_note: note });
}
