import { describe, expect, it } from "vitest";
import {
  afterRetry,
  backoffMs,
  isAlreadyUploaded,
  mine,
  nextSeq,
  nextToSend,
  ordered,
  overlayPending,
  shouldRetry,
  stepsToEntries,
  waitingTaskIds,
  type QueueEntry,
  type TaskEntry,
} from "@/lib/offline/queue-logic";
import { planSave } from "@/features/operations/save-plan";
import type { CleaningTask, OperationalUnit, Operations } from "@/lib/operations";

const unit = (o: Partial<OperationalUnit> = {}): OperationalUnit => ({
  id: "u1", name: "Room 4", type: "Deluxe", status: "Dirty", context: "", floor: 1, capacity: 2,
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
let n = 0;
const meta = (now = 1000) => ({ staffId: "s1", now, seqFrom: now, newId: () => `r${++n}` });

const entry = (o: Partial<TaskEntry> = {}): TaskEntry => ({
  kind: "task", id: "e", seq: 1, staffId: "s1", createdAt: 0, attempts: 0, nextAt: 0, label: "x",
  taskId: "t1", unitId: "u1", action: "save", base: {}, args: {}, ...o,
});

describe("send order", () => {
  it("sorts by seq, then by time made", () => {
    const list = [entry({ id: "c", seq: 3 }), entry({ id: "a", seq: 1, createdAt: 5 }), entry({ id: "b", seq: 1, createdAt: 9 })];
    expect(ordered(list).map((e) => e.id)).toEqual(["a", "b", "c"]);
  });

  it("only sends the signed-in person's work", () => {
    const list = [entry({ id: "x", staffId: "other", seq: 0 }), entry({ id: "y", seq: 5 })];
    expect(mine(list, "s1").map((e) => e.id)).toEqual(["y"]);
    expect(mine(list, undefined)).toEqual([]);
    expect(nextToSend(list, "s1", 10)).toEqual({ entry: list[1] });
  });

  it("never lets a later entry overtake one that is waiting", () => {
    const list = [entry({ id: "first", seq: 1, nextAt: 5000 }), entry({ id: "second", seq: 2, nextAt: 0 })];
    expect(nextToSend(list, "s1", 1000)).toEqual({ waitMs: 4000 });
    expect(nextToSend(list, "s1", 5000)).toEqual({ entry: list[0] });
  });

  it("nothing to send", () => {
    expect(nextToSend([], "s1", 0)).toBeNull();
  });

  it("send-order numbers never go backwards, even if the clock does", () => {
    expect(nextSeq([], 100)).toBe(100);
    expect(nextSeq([{ seq: 500 }], 100)).toBe(501);
  });
});

describe("retry with back-off", () => {
  it("doubles from 2s and stops at 60s", () => {
    const mid = () => 0.5; // no spread
    expect([0, 1, 2, 3, 4, 5, 6, 10].map((a) => backoffMs(a, mid))).toEqual([
      2000, 4000, 8000, 16000, 32000, 60000, 60000, 60000,
    ]);
  });

  it("spreads by at most 20% either way", () => {
    expect(backoffMs(0, () => 0)).toBe(1600);
    expect(backoffMs(0, () => 1)).toBe(2400);
  });

  it("afterRetry counts the try and sets the next time", () => {
    const e = afterRetry(entry({ attempts: 2 }), 10_000, () => 0.5);
    expect(e.attempts).toBe(3);
    expect(e.nextAt).toBe(18_000);
  });

  it("keeps waiting on lost signal, sign-in and busy servers; gives up when the server says no", () => {
    const net = (e: unknown) => e instanceof TypeError;
    expect(shouldRetry(new TypeError("Failed to fetch"), false, net)).toBe(true);
    expect(shouldRetry({ code: "P0001", message: "Task not found" }, true, net)).toBe(true); // offline
    expect(shouldRetry({ status: 401 }, false, net)).toBe(true);
    expect(shouldRetry({ code: "PGRST301", message: "JWT expired" }, false, net)).toBe(true);
    expect(shouldRetry({ status: 503 }, false, net)).toBe(true);
    expect(shouldRetry({ code: "P0001", message: "Task not found" }, false, net)).toBe(false);
    expect(shouldRetry({ code: "42501", message: "not allowed" }, false, net)).toBe(false);
  });

  it("a repeat upload that had already worked counts as done", () => {
    expect(isAlreadyUploaded({ statusCode: "409", message: "Duplicate" })).toBe(true);
    expect(isAlreadyUploaded({ message: "The resource already exists" })).toBe(true);
    expect(isAlreadyUploaded({ statusCode: "403", message: "new row violates row-level security" })).toBe(false);
  });
});

describe("screen edits into waiting entries", () => {
  it("start, tick, tick, finish: one entry each, in order, each with the 'before' the server checks", () => {
    const t0 = task();
    const t1 = task({ status: "In Progress", activity: [...t0.activity, { text: "Cleaning started", at }] });
    const start = stepsToEntries(planSave(ops([t1]), ops([t0])), ops([t0]), meta(1000))!;
    expect(start).toHaveLength(1);
    expect(start[0]).toMatchObject({
      action: "save", taskId: "t1", base: { status: "assigned" },
      args: { status: "in_progress", events: ["Cleaning started"] }, label: "Room 4: started cleaning",
      seq: 1000, staffId: "s1",
    });

    const ticked = [true, false, false, false, false, false];
    const t2 = { ...t1, checks: ticked };
    const tick = stepsToEntries(planSave(ops([t2]), ops([t1])), ops([t1]), meta(2000))!;
    expect(tick[0]).toMatchObject({ base: { checklist: Array(6).fill(false) }, args: { checklist: ticked } });
    expect(tick[0]!.base.status).toBeUndefined();

    const all = Array(6).fill(true);
    const t3 = { ...t2, checks: all, status: "Cleaned" as const };
    const finish = stepsToEntries(planSave(ops([t3]), ops([t2])), ops([t2]), meta(3000))!;
    expect(finish.map((e) => e.action)).toEqual(["save", "complete"]);
    expect(finish[0]).toMatchObject({ base: { checklist: ticked }, args: { checklist: all } });
    expect(finish[1]).toMatchObject({ base: { status: "in_progress" }, args: { ready: false }, label: "Room 4: finished cleaning" });
    expect(finish[1]!.seq).toBe(finish[0]!.seq + 1);
    expect(new Set([...start, ...tick, ...finish].map((e) => e.id)).size).toBe(4); // every request has its own id
  });

  it("anything that needs signal (assigning, keys, rooms) is not queued", () => {
    const t0 = task();
    const assigned = task({ assignee: "Kofi" });
    expect(stepsToEntries(planSave(ops([assigned]), ops([t0])), ops([t0]), meta())).toBeNull();
    const keys = ops([t0], [unit({ keys: 1 })]);
    expect(stepsToEntries(planSave(keys, ops([t0])), ops([t0]), meta())).toBeNull();
    expect(stepsToEntries([], ops([t0]), meta())).toBeNull();
  });
});

describe("waiting work shown on top of the server's answer", () => {
  it("a refresh does not undo ticks still waiting; the room shows as being cleaned", () => {
    const server = ops([task()]);
    const waiting: QueueEntry[] = [
      entry({ id: "b", seq: 2, args: { checklist: [true, true, false, false, false, false] } }),
      entry({ id: "a", seq: 1, args: { status: "in_progress" } }),
    ];
    const shown = overlayPending(server, waiting);
    expect(shown.tasks[0]).toMatchObject({ status: "In Progress", checks: [true, true, false, false, false, false] });
    expect(shown.units[0]!.status).toBe("Cleaning");
    expect(server.tasks[0]!.status).toBe("Assigned"); // the server copy is untouched
  });

  it("a finish waiting shows the room as cleaned or ready", () => {
    const server = ops([task({ status: "In Progress" })]);
    expect(overlayPending(server, [entry({ action: "complete", args: { ready: false } })]).tasks[0]!.status).toBe("Cleaned");
    expect(overlayPending(server, [entry({ action: "complete", args: { ready: true } })]).units[0]!.status).toBe("Ready");
  });

  it("knows which jobs have work waiting", () => {
    expect([...waitingTaskIds([entry({ taskId: "t9" })])]).toEqual(["t9"]);
  });
});
