import { describe, expect, it } from "vitest";
import { planSave } from "@/features/operations/save-plan";
import type { CleaningTask, OperationalUnit, Operations } from "@/lib/operations";

const unit = (o: Partial<OperationalUnit> = {}): OperationalUnit => ({
  id: "u1", name: "Room 101", type: "Deluxe", status: "Dirty", context: "", floor: 1, capacity: 2,
  amenities: [], accessible: false, keys: 2, ...o,
});
const task = (o: Partial<CleaningTask> = {}): CleaningTask => ({
  id: "t1", unitId: "u1", type: "Checkout", status: "Assigned", assignee: "Ama", priority: false,
  created: "2026-11-17T08:00:00Z", checks: Array(6).fill(false), itemNotes: Array(6).fill(""),
  itemPhotos: Array.from({ length: 6 }, () => []), notes: [], photos: [],
  activity: [{ text: "Task created", at: "2026-11-17T08:00:00Z" }], ...o,
});
const ops = (tasks: CleaningTask[], units: OperationalUnit[] = [unit()]): Operations => ({
  units, tasks, issues: [], inspectionRequired: false,
});
const at = "2026-11-17T09:00:00Z";

describe("planSave", () => {
  it("does nothing when nothing changed", () => {
    expect(planSave(ops([task()]), ops([task()]))).toEqual([]);
  });

  it("persists an assignee change", () => {
    const steps = planSave(
      ops([task({ assignee: "Kofi", activity: [...task().activity, { text: "Assigned to Kofi", at }] })]),
      ops([task()]),
    );
    expect(steps).toEqual([{ op: "assign", taskId: "t1", assignee: "Kofi", events: ["Assigned to Kofi"] }]);
  });

  it("assigning an unassigned task is one assign step (the server moves the status)", () => {
    const steps = planSave(
      ops([task({ status: "Assigned", assignee: "Ama" })]),
      ops([task({ status: "Unassigned", assignee: undefined })]),
    );
    expect(steps.map((s) => s.op)).toEqual(["assign"]);
  });

  it("persists checklist ticks, item notes and notes", () => {
    const checks = [true, false, false, false, false, false];
    const itemNotes = ["Stain on sheet", "", "", "", "", ""];
    const notes = [{ author: "Ama", text: "Low on towels", at }];
    const [step] = planSave(ops([task({ checks, itemNotes, notes })]), ops([task()]));
    expect(step).toMatchObject({ op: "saveTask", taskId: "t1", checklist: checks, itemNotes, notes });
    expect((step as { status?: string }).status).toBeUndefined();
  });

  it("start cleaning saves the status and leaves the unit change to the server", () => {
    const steps = planSave(
      ops([task({ status: "In Progress" })], [unit({ status: "Cleaning" })]),
      ops([task()], [unit()]),
    );
    expect(steps).toEqual([{ op: "saveTask", taskId: "t1", unitId: "u1", status: "In Progress", events: [] }]);
  });

  it("completing uses the complete function: cleaned = inspection, ready = ready", () => {
    const cleaned = planSave(
      ops([task({ status: "Cleaned" })], [unit({ status: "Cleaned" })]),
      ops([task({ status: "In Progress" })], [unit({ status: "Cleaning" })]),
    );
    expect(cleaned).toEqual([{ op: "complete", taskId: "t1", unitId: "u1", status: "Cleaned", events: [] }]);
    const ready = planSave(
      ops([task({ status: "Ready" })], [unit({ status: "Ready" })]),
      ops([task({ status: "Cleaned" })], [unit({ status: "Cleaned" })]),
    );
    expect(ready).toEqual([{ op: "complete", taskId: "t1", unitId: "u1", status: "Ready", events: [] }]);
  });

  it("a new task becomes a create step carrying its client id", () => {
    const fresh = task({ id: "11111111-1111-1111-1111-111111111111", status: "Unassigned", assignee: undefined });
    const steps = planSave(ops([task(), fresh]), ops([task()]));
    expect(steps).toEqual([{ op: "createTask", task: fresh, events: [] }]);
  });

  it("a task removed by undo is cancelled, never deleted", () => {
    const steps = planSave(ops([]), ops([task()]));
    expect(steps).toEqual([{ op: "saveTask", taskId: "t1", unitId: "u1", status: "Cancelled", events: ["Task removed"] }]);
  });

  it("blocking a unit sends the reason; a plain status change sends none", () => {
    const blocked = planSave(
      ops([], [unit({ status: "Out of Service", blockReason: "Leak", blockedAt: at })]),
      ops([], [unit({ status: "Ready" })]),
    );
    expect(blocked).toEqual([{ op: "unit", unitId: "u1", status: "Out of Service", reason: "Leak" }]);
    const dirty = planSave(
      ops([], [unit({ status: "Dirty", blockReason: "Checkout clean" })]),
      ops([], [unit({ status: "Ready" })]),
    );
    expect(dirty).toEqual([{ op: "unit", unitId: "u1", status: "Dirty" }]);
  });

  it("persists keys and floor/capacity", () => {
    const steps = planSave(
      ops([], [unit({ keys: 1, lostKey: "1 lost key", floor: 2, capacity: 3 })]),
      ops([], [unit()]),
    );
    expect(steps.map((s) => s.op)).toEqual(["keys", "unitFields"]);
  });
});
