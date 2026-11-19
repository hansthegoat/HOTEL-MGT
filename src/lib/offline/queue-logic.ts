/**
 * The waiting list for work done without signal: pure data and rules, so they can be tested.
 * The store and the sending live in queue.ts and send.ts.
 *
 * Every entry carries a client-made id. The server remembers the answer for that id
 * (docs/database/phase4_housekeeping.sql), so sending the same entry twice is safe.
 */
import { applyTask, type CleaningTask, type Operations, type TaskStatus } from "@/lib/operations";
import type { Step } from "@/features/operations/save-plan";

/** The words on anything still kept on this phone. */
export const WAITING_WORDS = "Waiting for signal. It will send by itself";

export interface QueuedPhoto {
  /** Also the file name: <property>/<issue>/<id>.jpg */
  id: string;
  blob: Blob;
  attached?: boolean;
  uploaded?: boolean;
  /** Set when the server refused this photo; it is then left out (with this reason). */
  skipped?: string;
}

interface EntryBase {
  /** Client request id (uuid): the server's repeat guard. */
  id: string;
  /** Send order. */
  seq: number;
  /** Whose work it is: only sent while the same person is signed in. */
  staffId: string;
  createdAt: number;
  attempts: number;
  /** Not before this time (ms). */
  nextAt: number;
  /** Plain words for the list: "Room 4: ticked an item". */
  label: string;
}

export interface TaskArgs {
  status?: string;
  checklist?: boolean[];
  item_notes?: string[];
  notes?: unknown[];
  events?: string[];
  ready?: boolean;
}

/** The fields the server compares before it changes anything. */
export interface TaskBase {
  status?: string;
  checklist?: boolean[];
  item_notes?: string[];
  notes?: unknown[];
}

export interface TaskEntry extends EntryBase {
  kind: "task";
  taskId: string;
  unitId: string;
  action: "save" | "complete";
  /** What the phone saw before, for the fields it changes: the server refuses if that moved. */
  base: TaskBase;
  args: TaskArgs;
}

export interface ReportEntry extends EntryBase {
  kind: "report";
  unitId: string;
  input: { category: string; priority: string; blocking: boolean; description: string };
  /** Filled in once the server has made the issue. */
  issueId?: string;
  propertyId?: string;
  photos: QueuedPhoto[];
}

export interface PhotosEntry extends EntryBase {
  kind: "photos";
  issueId: string;
  propertyId: string;
  photoKind: "report" | "fixed";
  photos: QueuedPhoto[];
}

export type QueueEntry = TaskEntry | ReportEntry | PhotosEntry;

/** What sending one entry came to. */
export type SendOutcome =
  | { type: "done"; issueId?: string; skipped?: string[] }
  | { type: "conflict"; message: string }
  | { type: "retry" }
  | { type: "failed"; message: string };

// ---- order and timing ------------------------------------------------------------------------------

export const ordered = <T extends Pick<EntryBase, "seq" | "createdAt">>(entries: readonly T[]): T[] =>
  [...entries].sort((a, b) => a.seq - b.seq || a.createdAt - b.createdAt);

/** The signed-in person's entries, in send order. */
export const mine = <T extends QueueEntry>(entries: readonly T[], staffId: string | undefined): T[] =>
  staffId ? ordered(entries.filter((e) => e.staffId === staffId)) : [];

/**
 * Wait before the next try: 2s, 4s, 8s ... capped at 60s, with +/-20% spread so many phones
 * coming back at once do not all knock at the same moment. random() is injectable for tests.
 */
export function backoffMs(attempts: number, random: () => number = Math.random): number {
  const base = Math.min(60_000, 2_000 * 2 ** Math.max(0, attempts));
  return Math.round(base * (0.8 + 0.4 * random()));
}

/**
 * The entry to send now, or how long to wait. Strictly in order: a later entry never overtakes
 * an earlier one that is waiting (a tick must not arrive before "start").
 */
export function nextToSend(
  entries: readonly QueueEntry[],
  staffId: string | undefined,
  now: number,
): { entry: QueueEntry } | { waitMs: number } | null {
  const head = mine(entries, staffId)[0];
  if (!head) return null;
  return head.nextAt <= now ? { entry: head } : { waitMs: head.nextAt - now };
}

export const afterRetry = <T extends QueueEntry>(entry: T, now: number, random: () => number = Math.random): T => ({
  ...entry,
  attempts: entry.attempts + 1,
  nextAt: now + backoffMs(entry.attempts, random),
});

/** Next send-order number: never goes backwards even if the phone clock does. */
export const nextSeq = (entries: readonly Pick<EntryBase, "seq">[], now: number) =>
  Math.max(now, ...entries.map((e) => e.seq + 1));

// ---- turning screen edits into entries --------------------------------------------------------------

/** App label -> database value: "In Progress" -> "in_progress". */
export const dbStatus = (label: string) => label.toLowerCase().replace(/ /g, "_");
const labelStatus = (value: string): TaskStatus =>
  value
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ") as TaskStatus;

/** Only these can wait for signal: starting, ticking, notes, finishing. Everything else needs signal. */
export const isQueueableStep = (s: Step): s is Extract<Step, { op: "saveTask" | "complete" }> =>
  s.op === "saveTask" || s.op === "complete";

const STEP_WORDS = (s: Extract<Step, { op: "saveTask" | "complete" }>) =>
  s.op === "complete"
    ? s.status === "Ready"
      ? "marked ready"
      : "finished cleaning"
    : s.status === "In Progress"
      ? "started cleaning"
      : s.status === "Cancelled"
        ? "cancelled the job"
        : s.status
          ? "changed the job"
          : s.checklist
            ? "ticked the list"
            : "added a note";

/**
 * Turns the save-plan steps of one edit into waiting-list entries, or null when any step is of a
 * kind that cannot wait (assigning, blocking a room, keys...).
 */
export function stepsToEntries(
  steps: readonly Step[],
  previous: Operations,
  meta: { staffId: string; now: number; seqFrom: number; newId: () => string },
): TaskEntry[] | null {
  if (!steps.length || !steps.every(isQueueableStep)) return null;
  const out: TaskEntry[] = [];
  // the "before" of the second step is the "after" of the first one
  const seen = new Map<string, CleaningTask>();
  for (const step of steps as Extract<Step, { op: "saveTask" | "complete" }>[]) {
    const old = seen.get(step.taskId) ?? previous.tasks.find((t) => t.id === step.taskId);
    if (!old) return null;
    const unitName = previous.units.find((u) => u.id === old.unitId)?.name ?? "Room";
    const base: TaskBase = {};
    const args: TaskArgs = { events: step.events };
    let after: CleaningTask = old;
    if (step.op === "complete") {
      base.status = dbStatus(old.status);
      args.ready = step.status === "Ready";
      after = { ...old, status: step.status };
    } else {
      if (step.status) {
        base.status = dbStatus(old.status);
        args.status = dbStatus(step.status);
        after = { ...after, status: step.status };
      }
      if (step.checklist) {
        base.checklist = old.checks;
        args.checklist = step.checklist;
        after = { ...after, checks: step.checklist };
      }
      if (step.itemNotes) {
        base.item_notes = old.itemNotes;
        args.item_notes = step.itemNotes;
        after = { ...after, itemNotes: step.itemNotes };
      }
      if (step.notes) {
        base.notes = old.notes;
        args.notes = step.notes;
        after = { ...after, notes: step.notes };
      }
    }
    seen.set(step.taskId, after);
    out.push({
      kind: "task",
      id: meta.newId(),
      seq: meta.seqFrom + out.length,
      staffId: meta.staffId,
      createdAt: meta.now,
      attempts: 0,
      nextAt: meta.now,
      label: `${unitName}: ${STEP_WORDS(step)}`,
      taskId: step.taskId,
      unitId: old.unitId,
      action: step.op === "complete" ? "complete" : "save",
      base,
      args,
    });
  }
  return out;
}

/**
 * Shows waiting work on top of what the server said, so a refresh does not undo the screen while
 * the phone is still waiting to send.
 */
export function overlayPending(data: Operations, entries: readonly QueueEntry[]): Operations {
  let next = data;
  for (const e of ordered(entries)) {
    if (e.kind !== "task") continue;
    const task = next.tasks.find((t) => t.id === e.taskId);
    if (!task) continue;
    let t: CleaningTask = task;
    if (e.action === "complete") {
      t = { ...t, status: e.args.ready ? "Ready" : "Cleaned" };
    } else {
      if (e.args.status) t = { ...t, status: labelStatus(e.args.status) };
      if (e.args.checklist) t = { ...t, checks: e.args.checklist };
      if (e.args.item_notes) t = { ...t, itemNotes: e.args.item_notes };
      if (e.args.notes) t = { ...t, notes: e.args.notes as CleaningTask["notes"] };
    }
    next = applyTask(next, t);
  }
  return next;
}

/** Task ids with work still waiting on this phone. */
export const waitingTaskIds = (entries: readonly QueueEntry[]) =>
  new Set(entries.flatMap((e) => (e.kind === "task" ? [e.taskId] : [])));

// ---- errors -------------------------------------------------------------------------------------------

type ErrorLike = { code?: unknown; status?: unknown; statusCode?: unknown; message?: unknown; name?: unknown };

/**
 * Keep waiting (signal, sign-in, server busy) or give up (the server said no)? A person who got
 * signed out keeps their work: it goes once they sign in again.
 */
export function shouldRetry(err: unknown, offline: boolean, isNetwork: (e: unknown) => boolean): boolean {
  if (offline || isNetwork(err)) return true;
  const e = (err ?? {}) as ErrorLike;
  const status = Number(e.status ?? e.statusCode);
  if (status === 401 || status === 408 || status === 429 || status >= 500) return true;
  if (e.code === "PGRST301" || e.code === "PGRST303") return true; // JWT expired / invalid
  if (typeof e.message === "string" && /jwt|token|timeout|temporarily|gateway/i.test(e.message)) return true;
  if (e.name === "StorageUnknownError") return true;
  return false;
}

/** The storage answer to "this file is already there" (a retry of an upload that had worked). */
export function isAlreadyUploaded(err: unknown): boolean {
  const e = (err ?? {}) as ErrorLike;
  return String(e.statusCode ?? e.status ?? "") === "409" || /already exists|duplicate/i.test(String(e.message ?? ""));
}
