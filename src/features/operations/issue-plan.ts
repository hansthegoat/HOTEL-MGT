import type { MaintenanceIssue, Operations } from "@/lib/operations";
import {
  addIssueNote,
  assignIssue,
  blockIssueUnit,
  cancelIssue,
  reopenIssue,
  resolveIssue,
  startIssue,
  unblockIssueUnit,
  updateIssueDetails,
} from "@/lib/api/maintenance";

/** One database function call that an edit of an issue turns into. Pure data, so it can be tested. */
export type IssueStep =
  | { op: "assign"; id: string; assignee: string | undefined }
  | { op: "start"; id: string }
  | { op: "resolve"; id: string; note: string }
  | { op: "reopen"; id: string; reason: string }
  | { op: "note"; id: string; text: string }
  | { op: "details"; id: string; priority?: MaintenanceIssue["priority"]; category?: string; description?: string }
  | { op: "cancel"; id: string; reason: string }
  | { op: "block"; id: string; unitId: string; reason: string }
  | { op: "unblock"; id: string; unitId: string; reason: string };

/** Text after "Label: " in the newest activity line the screen added ("Returned to sale: reason · Ama"). */
function reasonFromActivity(next: MaintenanceIssue, prev: MaintenanceIssue, fallback: string) {
  const line = next.activity.slice(prev.activity.length).at(-1)?.text ?? "";
  const after = line.includes(": ") ? line.slice(line.indexOf(": ") + 2) : line;
  return after.replace(/\s·\s[^·]*$/, "").trim() || fallback;
}

/** Turns "the issue now" vs "before" into the function calls the server needs. Order matters. */
export function planIssueSteps(next: Operations, previous: Operations): IssueStep[] {
  const steps: IssueStep[] = [];
  for (const issue of next.issues) {
    const old = previous.issues.find((i) => i.id === issue.id);
    if (!old || JSON.stringify(old) === JSON.stringify(issue)) continue;
    const id = issue.id;

    if (old.assignee !== issue.assignee) steps.push({ op: "assign", id, assignee: issue.assignee });

    if (old.status !== issue.status) {
      if (issue.status === "In Progress") steps.push({ op: "start", id });
      else if (issue.status === "Resolved") steps.push({ op: "resolve", id, note: issue.resolution ?? "" });
      else if (old.status === "Resolved" && (issue.status === "New" || issue.status === "Assigned"))
        steps.push({ op: "reopen", id, reason: reasonFromActivity(issue, old, "Reopened") });
      else if (issue.status === "Cancelled")
        steps.push({ op: "cancel", id, reason: reasonFromActivity(issue, old, "Cancelled from the issue screen") });
    }

    for (const n of issue.notes.slice(old.notes.length)) steps.push({ op: "note", id, text: n.text });

    const details: Extract<IssueStep, { op: "details" }> = { op: "details", id };
    if (old.priority !== issue.priority) details.priority = issue.priority;
    if (old.category !== issue.category) details.category = issue.category;
    if (old.description !== issue.description) details.description = issue.description;
    if (details.priority || details.category || details.description) steps.push(details);

    if (old.blocking !== issue.blocking) {
      if (issue.blocking) {
        const unit = next.units.find((u) => u.id === issue.unitId);
        steps.push({
          op: "block",
          id,
          unitId: issue.unitId,
          reason: unit?.blockReason || reasonFromActivity(issue, old, "Blocked"),
        });
      } else {
        steps.push({ op: "unblock", id, unitId: issue.unitId, reason: reasonFromActivity(issue, old, "Repair checked") });
      }
    }
  }
  return steps;
}

/** Units whose status the issue steps already change on the server (so the unit step is skipped). */
export const unitsCoveredByIssueSteps = (steps: IssueStep[]) =>
  new Set(steps.flatMap((s) => (s.op === "block" || s.op === "unblock" ? [s.unitId] : [])));

export async function runIssueStep(step: IssueStep): Promise<void> {
  switch (step.op) {
    case "assign":
      await assignIssue(step.id, step.assignee);
      return;
    case "start":
      await startIssue(step.id);
      return;
    case "resolve":
      await resolveIssue(step.id, step.note);
      return;
    case "reopen":
      await reopenIssue(step.id, step.reason);
      return;
    case "note":
      await addIssueNote(step.id, step.text);
      return;
    case "details":
      await updateIssueDetails(step.id, {
        ...(step.priority ? { priority: step.priority } : {}),
        ...(step.category ? { category: step.category } : {}),
        ...(step.description ? { description: step.description } : {}),
      });
      return;
    case "cancel":
      await cancelIssue(step.id, step.reason);
      return;
    case "block":
      await blockIssueUnit(step.id, step.reason);
      return;
    case "unblock":
      await unblockIssueUnit(step.id, step.reason);
      return;
  }
}
