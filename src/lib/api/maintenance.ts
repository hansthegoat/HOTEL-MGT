import { supabase } from "../supabase";
import { callRpc } from "./rpc";
import {
  issueStatuses,
  priorities,
  unitStatuses,
  type IssueInput,
  type IssueStatus,
  type MaintenanceIssue,
  type Note,
  type Photo,
  type Event,
  type Priority,
  type UnitStatus,
} from "../operations";

/** "in_progress" -> "In Progress" for any of the given labels (case-insensitive match). */
function fromDb<T extends string>(value: unknown, labels: readonly T[], fallback: T): T {
  const key = String(value ?? "").toLowerCase().replace(/_/g, " ");
  return labels.find((l) => l.toLowerCase() === key) ?? fallback;
}
/** "In Progress" -> "in_progress" */
export const toDb = (label: string) => label.toLowerCase().replace(/ /g, "_");

export const unitStatusFromDb = (s: unknown): UnitStatus => fromDb(s, unitStatuses, "Ready");
const issueStatusFromDb = (s: unknown): IssueStatus =>
  fromDb(s, [...issueStatuses, "Cancelled"] as const, "New");
const priorityFromDb = (s: unknown): Priority => fromDb(s, priorities, "Normal");

const asArray = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

interface IssueRow {
  id: string;
  property_id?: string | null;
  unit_id: string;
  category: string;
  priority: string;
  status: string;
  blocking: boolean;
  description: string;
  reporter_name: string;
  reported_by_housekeeping: boolean;
  assignee_name: string | null;
  resolution: string | null;
  resolved_at: string | null;
  previous_unit_status: string | null;
  notes: unknown;
  photos: unknown;
  activity: unknown;
  created_at: string;
}

function toIssue(r: IssueRow): MaintenanceIssue {
  return {
    id: r.id,
    propertyId: r.property_id ?? undefined,
    unitId: r.unit_id,
    category: r.category,
    priority: priorityFromDb(r.priority),
    status: issueStatusFromDb(r.status),
    assignee: r.assignee_name ?? undefined,
    blocking: r.blocking,
    created: r.created_at,
    reporter: r.reporter_name,
    housekeeper: r.reported_by_housekeeping,
    description: r.description,
    notes: asArray<Note>(r.notes),
    photos: asArray<Photo>(r.photos),
    activity: asArray<Event>(r.activity),
    resolved: r.resolved_at ?? undefined,
    resolution: r.resolution ?? undefined,
    previousStatus: r.previous_unit_status ? unitStatusFromDb(r.previous_unit_status) : undefined,
  };
}

export async function getIssues(): Promise<MaintenanceIssue[]> {
  const { data, error } = await supabase
    .from("maintenance_issues")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data as IssueRow[] | null ?? []).map(toIssue);
}

/** Creates the issue and, when blocking, takes the unit out of service — atomically, server-side. */
export async function reportIssue(input: IssueInput): Promise<MaintenanceIssue> {
  const { data, error } = await supabase.rpc("report_maintenance_issue", {
    p_unit_id: input.unitId,
    p_category: input.category,
    p_priority: input.priority,
    p_blocking: input.blocking,
    p_description: input.description,
    p_photos: input.photos,
  });
  if (error) throw error;
  return toIssue(data as IssueRow);
}

/**
 * Issue changes go through database functions only (docs/database/phase3_lockdown.sql): the server
 * checks the role, stamps author and time, and appends the history. The browser never writes the
 * maintenance_issues table directly.
 */
export interface IssueResult {
  issue_id: string;
  status: string;
  changed: boolean;
}
const issueRpc = (fn: string, args: Record<string, unknown>) => callRpc<IssueResult>(fn, args);

/** assignee undefined = unassign (managers only). */
export const assignIssue = (id: string, assignee?: string) =>
  issueRpc("mi_assign", { p_id: id, p_assignee_name: assignee ?? null });
export const startIssue = (id: string) => issueRpc("mi_start", { p_id: id });
/** The note (10+ characters) is the resolution text; the photo is an optional "after" picture. */
export const resolveIssue = (id: string, note: string, photo?: Photo) =>
  issueRpc("mi_resolve", { p_id: id, p_note: note, p_photo: photo ?? null });
export const reopenIssue = (id: string, reason?: string) =>
  issueRpc("mi_reopen", { p_id: id, p_reason: reason ?? null });
export const addIssueNote = (id: string, text: string) =>
  issueRpc("mi_add_note", { p_id: id, p_text: text });
/** Fields left out stay as they are. */
export const updateIssueDetails = (
  id: string,
  patch: { priority?: Priority; category?: string; description?: string },
) =>
  issueRpc("mi_update", {
    p_id: id,
    p_priority: patch.priority ? toDb(patch.priority) : null,
    p_category: patch.category ?? null,
    p_description: patch.description ?? null,
  });
export const cancelIssue = (id: string, reason: string) =>
  issueRpc("mi_cancel", { p_id: id, p_reason: reason });
export const blockIssueUnit = (id: string, reason: string) =>
  issueRpc("mi_block_unit", { p_id: id, p_reason: reason });
export const unblockIssueUnit = (id: string, reason?: string) =>
  issueRpc("mi_unblock_unit", { p_id: id, p_reason: reason ?? null });
