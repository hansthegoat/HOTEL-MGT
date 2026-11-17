import { supabase } from "../supabase";
import { friendlyError } from "../errors";
import { callRpc, NeedsDatabaseUpdateError } from "./rpc";

/**
 * Night audit. The browser can only READ past audits and ask the server to run one; the server posts the
 * room charges and closes the day (see docs/database/phase3_night_audit.sql). Nothing here writes night_audits.
 */

export interface AuditException {
  kind: string;
  message: string;
  reservationId: string | null;
  room: string | null;
  guest: string | null;
  amount: number | null;
}

export interface AuditResult {
  businessDate: string;
  alreadyClosed: boolean;
  roomsCharged: number;
  amountCharged: number;
  exceptions: AuditException[];
  closedAt: string | null;
  closedByName: string | null;
}

export interface AuditDay extends AuditResult {
  id: string;
  status: "scheduled" | "running" | "closed" | "failed";
  runByScheduler: boolean;
}

export const NOT_SWITCHED_ON_MESSAGE = "The new night audit is not switched on yet. The owner needs to turn it on first.";

export const nightAuditNotSwitchedOn = (err: unknown): boolean => err instanceof NeedsDatabaseUpdateError;

export function nightAuditError(err: unknown): string {
  return nightAuditNotSwitchedOn(err) ? NOT_SWITCHED_ON_MESSAGE : friendlyError(err);
}

const TZ = "Africa/Accra";

/** The business day in Accra. It rolls over at 06:00, so the 03:00 run closes the night that just ended. */
export function currentBusinessDate(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() - 6 * 3600_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(shifted);
}

type Json = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const numOr = (v: unknown, d = 0): number => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : d;
};

export function mapException(e: Json): AuditException {
  return {
    kind: str(e["kind"]) ?? "other",
    message: str(e["message"]) ?? "Needs a look",
    reservationId: str(e["reservation_id"]),
    room: str(e["room"]),
    guest: str(e["guest"]),
    amount: e["amount"] == null ? null : numOr(e["amount"]),
  };
}

/** Reads the JSON the function returns (or stores). Tolerates missing parts. */
export function mapResult(raw: unknown): AuditResult {
  const r = (raw && typeof raw === "object" ? raw : {}) as Json;
  const ex = Array.isArray(r["exceptions"]) ? (r["exceptions"] as Json[]) : [];
  return {
    businessDate: str(r["business_date"]) ?? "",
    alreadyClosed: r["already_closed"] === true,
    roomsCharged: numOr(r["rooms_charged"]),
    amountCharged: numOr(r["amount_charged"]),
    exceptions: ex.map(mapException),
    closedAt: str(r["closed_at"]),
    closedByName: str(r["closed_by_name"]),
  };
}

export function mapDay(row: Json): AuditDay {
  const res = mapResult(row["results"]);
  return {
    ...res,
    id: String(row["id"]),
    businessDate: String(row["business_date"]),
    status: (str(row["status"]) ?? "scheduled") as AuditDay["status"],
    roomsCharged: row["rooms_charged"] == null ? res.roomsCharged : numOr(row["rooms_charged"]),
    amountCharged: row["amount_charged"] == null ? res.amountCharged : numOr(row["amount_charged"]),
    closedAt: str(row["closed_at"]),
    closedByName: str(row["closed_by_name"]),
    runByScheduler: row["run_by_scheduler"] === true,
  };
}

/** Past and current audit days, newest first. Read only. */
export async function getAuditHistory(limit = 30): Promise<AuditDay[]> {
  const { data, error } = await supabase
    .from("night_audits")
    .select("*")
    .order("business_date", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return ((data ?? []) as Json[]).map(mapDay);
}

export interface AuditPreview {
  guests: number;
  missingRates: string[];
}

/** What a run would post: how many checked-in stays, and which rooms have no rate. */
export async function getAuditPreview(businessDate: string): Promise<AuditPreview> {
  const { data, error } = await supabase
    .from("reservations")
    .select("id, check_in, units(name, rate)")
    .eq("status", "checked_in")
    .lte("check_in", businessDate);
  if (error) throw error;
  type U = { name: string; rate: number | null };
  type Row = { units: U | U[] | null };
  const rows = (data ?? []) as unknown as Row[];
  const unit = (r: Row) => (Array.isArray(r.units) ? r.units[0] : r.units);
  const missing = rows.map(unit).filter((u): u is U => !!u && !(Number(u.rate) > 0));
  return { guests: rows.length, missingRates: missing.map((u) => u.name) };
}

/** Asks the server to run the night audit. Not retried automatically: a person looks at the result. */
export async function runNightAudit(businessDate?: string): Promise<AuditResult> {
  const raw = await callRpc<unknown>("run_night_audit", businessDate ? { p_business_date: businessDate } : {});
  return mapResult(raw);
}
