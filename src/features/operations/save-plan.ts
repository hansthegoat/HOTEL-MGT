import type { CleaningTask, OperationalUnit, Operations, UnitStatus } from "@/lib/operations";
import { supabase } from "@/lib/supabase";
import { assignTask, completeTask, createTask, recordUnitKeys, saveTask, setUnitBlock } from "@/lib/api/housekeeping";
import { NeedsDatabaseUpdateError } from "@/lib/api/rpc";
import { toDb } from "@/lib/api/maintenance";

/** One database write that a screen edit turns into. Pure data, so it can be tested. */
export type Step =
  | { op: "createTask"; task: CleaningTask; events: string[] }
  | { op: "assign"; taskId: string; assignee: string | undefined; events: string[] }
  | {
      op: "saveTask";
      taskId: string;
      unitId: string;
      status?: CleaningTask["status"];
      checklist?: boolean[];
      itemNotes?: string[];
      notes?: CleaningTask["notes"];
      events: string[];
    }
  | { op: "complete"; taskId: string; unitId: string; status: "Cleaned" | "Ready"; events: string[] }
  | { op: "unit"; unitId: string; status: UnitStatus; reason?: string }
  | { op: "keys"; unit: OperationalUnit }
  | { op: "unitFields"; unitId: string; floor: number; capacity: number };

const BLOCKING: UnitStatus[] = ["Out of Service", "Maintenance", "House Use"];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The unit status a task status leaves behind (mirrors applyTask and hk_sync_unit). */
export const unitStatusForTask = (s: CleaningTask["status"]): UnitStatus | undefined =>
  s === "In Progress" ? "Cleaning" : s === "Cleaned" ? "Cleaned" : s === "Ready" ? "Ready" : undefined;

/** Activity lines added by this edit (a brand-new task already has its "created" line server-side). */
const newEvents = (next: CleaningTask, prev?: CleaningTask) =>
  next.activity.slice(prev ? prev.activity.length : 1).map((e) => e.text);

/** Turns "what the screen looks like now" vs "before" into the database writes needed. */
export function planSave(next: Operations, previous: Operations): Step[] {
  const steps: Step[] = [];
  const synced = new Map<string, UnitStatus>(); // unit id -> status the server sets via the task

  for (const task of next.tasks) {
    const old = previous.tasks.find((t) => t.id === task.id);
    if (!old) {
      steps.push({ op: "createTask", task, events: newEvents(task) });
      const s = unitStatusForTask(task.status);
      if (s) synced.set(task.unitId, s);
      continue;
    }
    let pending = newEvents(task, old); // attached to the first step for this task
    const take = () => {
      const e = pending;
      pending = [];
      return e;
    };
    const assigneeChanged = old.assignee !== task.assignee;
    const statusChanged = old.status !== task.status;

    if (assigneeChanged) steps.push({ op: "assign", taskId: task.id, assignee: task.assignee, events: take() });

    // assigning already moves Unassigned <-> Assigned on the server
    const assignCovers =
      assigneeChanged &&
      ((old.status === "Unassigned" && task.status === "Assigned") ||
        (old.status === "Assigned" && task.status === "Unassigned"));
    const completing = statusChanged && (task.status === "Cleaned" || task.status === "Ready");

    const content: { checklist?: boolean[]; itemNotes?: string[]; notes?: CleaningTask["notes"] } = {};
    if (!same(old.checks, task.checks)) content.checklist = task.checks;
    if (!same(old.itemNotes, task.itemNotes)) content.itemNotes = task.itemNotes;
    if (!same(old.notes, task.notes)) content.notes = task.notes;
    const status = statusChanged && !completing && !assignCovers ? task.status : undefined;
    if (status || Object.keys(content).length) {
      steps.push({ op: "saveTask", taskId: task.id, unitId: task.unitId, ...(status ? { status } : {}), ...content, events: take() });
    }
    if (completing) {
      steps.push({ op: "complete", taskId: task.id, unitId: task.unitId, status: task.status as "Cleaned" | "Ready", events: take() });
    }
    if (statusChanged) {
      const s = unitStatusForTask(task.status);
      if (s) synced.set(task.unitId, s);
    }
  }

  // A task that disappeared (undo of "create") is cancelled, never deleted
  for (const old of previous.tasks) {
    if (!next.tasks.some((t) => t.id === old.id) && old.status !== "Cancelled") {
      steps.push({ op: "saveTask", taskId: old.id, unitId: old.unitId, status: "Cancelled", events: ["Task removed"] });
    }
  }

  for (const unit of next.units) {
    const old = previous.units.find((u) => u.id === unit.id);
    if (!old) continue;
    const statusChanged = old.status !== unit.status;
    const reasonChanged = BLOCKING.includes(unit.status) && old.blockReason !== unit.blockReason;
    if ((statusChanged && synced.get(unit.id) !== unit.status) || (!statusChanged && reasonChanged)) {
      steps.push({
        op: "unit",
        unitId: unit.id,
        status: unit.status,
        ...(BLOCKING.includes(unit.status) && unit.blockReason ? { reason: unit.blockReason } : {}),
      });
    }
    if (old.keys !== unit.keys || old.keyGuest !== unit.keyGuest || old.lostKey !== unit.lostKey) {
      steps.push({ op: "keys", unit });
    }
    if (old.floor !== unit.floor || old.capacity !== unit.capacity) {
      steps.push({ op: "unitFields", unitId: unit.id, floor: unit.floor, capacity: unit.capacity });
    }
  }
  return steps;
}

/** Old behaviour (direct table updates), used only while the new SQL is not installed yet. */
async function legacyTaskStatus(taskId: string, unitId: string, status: CleaningTask["status"]) {
  const { error } = await supabase
    .from("housekeeping_tasks")
    .update({
      status: toDb(status),
      completed_at: status === "Ready" || status === "Cleaned" ? new Date().toISOString() : null,
    })
    .eq("id", taskId);
  if (error) throw error;
  const unitStatus = unitStatusForTask(status);
  if (unitStatus) await legacyUnitStatus(unitId, unitStatus); // old code also moved the unit
}
async function legacyUnitStatus(unitId: string, status: string) {
  const { error } = await supabase.from("units").update({ status: toDb(status) }).eq("id", unitId);
  if (error) throw error;
}

async function withLegacy(run: () => Promise<unknown>, legacy?: () => Promise<unknown>) {
  try {
    await run();
  } catch (e) {
    if (e instanceof NeedsDatabaseUpdateError && legacy) {
      console.warn(`${e.fn} is not installed - using the old save path. Apply docs/database/phase2_housekeeping.sql`);
      await legacy();
      return;
    }
    throw e;
  }
}

export async function runStep(step: Step): Promise<void> {
  switch (step.op) {
    case "createTask": {
      const t = step.task;
      await createTask({
        id: t.id,
        unitId: t.unitId,
        type: t.type,
        priority: t.priority,
        assignee: t.assignee,
        status: t.status,
        events: step.events,
      });
      return;
    }
    case "assign":
      await assignTask(step.taskId, step.assignee, step.events);
      return;
    case "saveTask": {
      const status = step.status;
      return withLegacy(
        () =>
          saveTask(step.taskId, {
            ...(status ? { status } : {}),
            ...(step.checklist ? { checklist: step.checklist } : {}),
            ...(step.itemNotes ? { itemNotes: step.itemNotes } : {}),
            ...(step.notes ? { notes: step.notes } : {}),
            events: step.events,
          }),
        status ? () => legacyTaskStatus(step.taskId, step.unitId, status) : undefined,
      );
    }
    case "complete":
      return withLegacy(
        () => completeTask(step.taskId, step.status === "Ready", step.events),
        () => legacyTaskStatus(step.taskId, step.unitId, step.status),
      );
    case "unit":
      return withLegacy(
        () => setUnitBlock(step.unitId, step.status, step.reason),
        () => legacyUnitStatus(step.unitId, step.status),
      );
    case "keys":
      await recordUnitKeys(step.unit.id, step.unit.keys, step.unit.keyGuest, step.unit.lostKey);
      return;
    case "unitFields": {
      const { error } = await supabase
        .from("units")
        .update({ floor: step.floor, capacity: step.capacity })
        .eq("id", step.unitId);
      if (error) throw error;
    }
  }
}
