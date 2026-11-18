import { subDays, startOfDay } from "date-fns";
import { supabase } from "../supabase";
import { KIND_TABLES, type AuditFilterKind, type AuditRow } from "@/features/audit/describe";

/**
 * Read-only view of audit_log. The database only lets owner, manager and finance read it, and
 * nobody can change or delete a row. Newest first, paged by (at, id) so rows never repeat or skip.
 */

export const AUDIT_PAGE_SIZE = 30;
export type AuditRange = "today" | "7" | "30";

export interface AuditCursor {
  at: string;
  id: number;
}
export interface AuditPage {
  rows: AuditRow[];
  next: AuditCursor | null;
}
export interface AuditFilters {
  kind: AuditFilterKind;
  range: AuditRange;
  personId: string | null;
}

export const rangeStart = (range: AuditRange, now = new Date()) =>
  startOfDay(range === "today" ? now : subDays(now, range === "7" ? 6 : 29)).toISOString();

type Rec = Record<string, unknown>;
export function mapAuditRow(r: Rec): AuditRow {
  return {
    id: Number(r["id"]),
    at: String(r["at"]),
    actorId: typeof r["actor_id"] === "string" ? r["actor_id"] : null,
    actorName: typeof r["actor_name"] === "string" ? r["actor_name"] : null,
    action: r["action"] as AuditRow["action"],
    table: String(r["table_name"]),
    oldData: (r["old_data"] as Rec | null) ?? null,
    newData: (r["new_data"] as Rec | null) ?? null,
  };
}

export async function getAuditPage(f: AuditFilters, cursor: AuditCursor | null): Promise<AuditPage> {
  let q = supabase
    .from("audit_log")
    .select("id, at, actor_id, actor_name, action, table_name, old_data, new_data")
    .gte("at", rangeStart(f.range))
    .order("at", { ascending: false })
    .order("id", { ascending: false })
    .limit(AUDIT_PAGE_SIZE + 1);
  if (f.kind !== "all") {
    if (f.kind === "other") {
      const known = Object.values(KIND_TABLES).flat();
      q = q.not("table_name", "in", `(${known.join(",")})`);
    } else q = q.in("table_name", KIND_TABLES[f.kind]);
  }
  if (f.personId) q = q.eq("actor_id", f.personId);
  if (cursor) q = q.or(`at.lt.${cursor["at"]},and(at.eq.${cursor["at"]},id.lt.${cursor["id"]})`);
  const { data, error } = await q;
  if (error) throw error;
  const rows = ((data ?? []) as Rec[]).map(mapAuditRow);
  const more = rows.length > AUDIT_PAGE_SIZE;
  const page = more ? rows.slice(0, AUDIT_PAGE_SIZE) : rows;
  const last = page[page.length - 1];
  return { rows: page, next: more && last ? { at: last["at"], id: last["id"] } : null };
}

/** People who can appear in the "who" filter. Empty when this role may not read the team. */
export async function getAuditPeople(): Promise<{ id: string; name: string }[]> {
  const { data, error } = await supabase.from("staff").select("id, full_name").order("full_name");
  if (error) return [];
  return ((data ?? []) as Rec[]).map((s) => ({ id: String(s["id"]), name: String(s["full_name"] ?? "") })).filter((p) => p["name"]);
}
