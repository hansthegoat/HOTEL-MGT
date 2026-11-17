import { supabase } from "../supabase";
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

/** Persists the editable fields of an existing issue. */
export async function updateIssue(issue: MaintenanceIssue) {
  const { error } = await supabase
    .from("maintenance_issues")
    .update({
      status: toDb(issue.status),
      priority: toDb(issue.priority),
      category: issue.category,
      blocking: issue.blocking,
      description: issue.description,
      assignee_name: issue.assignee ?? null,
      resolution: issue.resolution ?? null,
      resolved_at: issue.resolved ?? null,
      notes: issue.notes,
      photos: issue.photos,
      activity: issue.activity,
    })
    .eq("id", issue.id);
  if (error) throw error;
}
