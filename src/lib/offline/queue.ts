/**
 * The phone's waiting list for housekeeping and fault reports. Work goes in here first, shows on
 * screen at once, and is sent in order: straight away when there is signal, otherwise when the
 * signal comes back (online event), on a timer that backs off, and whenever the app is opened.
 *
 * The app must already be open (or be opened with signal) to send: there is no background sync.
 * If the phone's storage is blocked (private mode, full), `queueUsable()` is false and the screens
 * fall back to sending straight away, with a warning.
 */
import { idbAll, idbDelete, idbPut } from "./idb";
import { sendEntry, hasSession } from "./send";
import { afterRetry, nextSeq, nextToSend, type QueueEntry, type SendOutcome } from "./queue-logic";

export type { QueueEntry } from "./queue-logic";

type Listener = () => void;
export interface QueueEvents {
  /** The server kept someone else's change, or refused; the entry is gone. */
  onRefused?: (entry: QueueEntry, message: string) => void;
  /** Sent. `skipped` lists photos the server would not take. */
  onSent?: (entry: QueueEntry, outcome: Extract<SendOutcome, { type: "done" }>) => void;
}

let entries: QueueEntry[] = [];
let usable: boolean | null = null; // null = not checked yet
let loading: Promise<void> | null = null;
let flushing: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let staffId: string | undefined;
let started = false;
let events: QueueEvents = {};
const listeners = new Set<Listener>();

const emit = () => listeners.forEach((l) => l());

export const subscribeQueue = (l: Listener) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const getQueue = (): readonly QueueEntry[] => entries;
/** null until checked; false when this phone cannot keep work (falls back to sending straight away). */
export const queueUsable = () => usable;
export const setQueueEvents = (e: QueueEvents) => {
  events = e;
};

/** Reads the list kept on the phone (once). Safe to call many times. */
export function loadQueue(): Promise<void> {
  if (!loading) {
    loading = idbAll<QueueEntry>()
      .then((saved) => {
        const known = new Set(entries.map((e) => e.id));
        entries = [...entries, ...saved.filter((e) => e && !known.has(e.id))];
        usable = true;
      })
      .catch((e: unknown) => {
        console.warn("Offline storage is not available on this phone", e);
        usable = false;
      })
      .finally(emit);
  }
  return loading;
}

/** Whose work may be sent: only the signed-in person's. */
export function setQueueUser(id: string | undefined) {
  if (staffId === id) return;
  staffId = id;
  kickQueue();
}

/** Start listening for signal and send what is waiting ("on app open"). Idempotent. */
export function startQueue() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("online", () => kickQueue(true));
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) kickQueue(true);
  });
  void loadQueue().then(() => kickQueue(true));
}

/** Keeps entries on the phone and sends them as soon as it can. Throws if the phone could not keep them. */
export async function enqueue(list: QueueEntry[]): Promise<void> {
  await loadQueue();
  if (!usable) throw new Error("This phone cannot keep work without signal.");
  for (const e of list) await idbPut(e); // throws if storage is full or blocked
  entries = [...entries, ...list];
  emit();
  kickQueue();
}

export const newSeq = (now = Date.now()) => nextSeq(entries, now);

async function persist(e: QueueEntry) {
  try {
    await idbPut(e);
  } catch {
    // the copy in memory still sends; only a reload before then would lose it
  }
}
async function drop(id: string) {
  entries = entries.filter((e) => e.id !== id);
  emit();
  try {
    await idbDelete(id);
  } catch {
    // a leftover copy is harmless: the server answers a repeat from memory
  }
}

/** Send what is due now. `now` = also skip the back-off wait (signal just came back). */
export function kickQueue(now = false) {
  if (now) entries = entries.map((e) => (e.nextAt > Date.now() ? { ...e, nextAt: Date.now() } : e));
  if (timer) clearTimeout(timer);
  timer = undefined;
  void flushQueue();
}

/** Sends entries in order until the list is empty or one must wait. Returns when it stops. */
export function flushQueue(): Promise<void> {
  if (!flushing) {
    flushing = run().finally(() => {
      flushing = null;
    });
  }
  return flushing;
}

async function run() {
  await loadQueue();
  for (;;) {
    const next = nextToSend(entries, staffId, Date.now());
    if (!next) return;
    if ("waitMs" in next) {
      timer = setTimeout(() => void flushQueue(), Math.min(next.waitMs, 60_000));
      return;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) return; // the online event resumes
    if (!(await hasSession())) return; // signed out: keep the work, send after sign-in

    const entry = next.entry;
    const outcome = await sendEntry(entry, () => persist(entry));
    if (outcome.type === "retry") {
      const later = afterRetry(entry, Date.now());
      entries = entries.map((e) => (e.id === entry.id ? later : e));
      emit();
      await persist(later);
      continue; // the next loop turn sets the timer
    }
    await drop(entry.id);
    if (outcome.type === "done") {
      events.onSent?.(entry, outcome);
      continue;
    }
    // Refused: later changes to the same job were made on top of it, so they go too (one message).
    if (entry.kind === "task") {
      for (const later of entries.filter((e) => e.kind === "task" && e.taskId === entry.taskId && e.staffId === entry.staffId)) {
        await drop(later.id);
      }
    }
    events.onRefused?.(entry, outcome.message);
  }
}
