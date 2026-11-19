import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import type { Operations, OperationalUnit, CleaningTask, MaintenanceIssue } from "@/lib/operations";
import { getIssues, unitStatusFromDb } from "@/lib/api/maintenance";
import { friendlyError } from "@/lib/errors";
import { planSave, runStep } from "./save-plan";
import { planIssueSteps, runIssueStep, unitsCoveredByIssueSteps } from "./issue-plan";
import { getStaff } from "@/lib/auth";
import {
  enqueue,
  getQueue,
  loadQueue,
  newSeq,
  queueUsable,
  setQueueEvents,
  setQueueUser,
  startQueue,
} from "@/lib/offline/queue";
import { WAITING_WORDS, mine, overlayPending, stepsToEntries } from "@/lib/offline/queue-logic";

/** The signed-in person's id, or undefined outside the signed-in shell (tests, sign-in screens). */
function currentStaffId(): string | undefined {
  try {
    return getStaff().id;
  } catch {
    return undefined;
  }
}

let warnedNoStorage = false;

export const operationsKey = ["operations"] as const;

// Helper to convert "in_progress" to "In Progress"
const formatStatus = (s: string) => s.split("_").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

/** Issues load independently so a missing table (SQL not applied yet) doesn't break housekeeping. */
async function fetchIssuesSafely(): Promise<MaintenanceIssue[]> {
  try {
    return await getIssues();
  } catch (error) {
    if ((error as { code?: string }).code === "PGRST205") {
      console.warn("maintenance_issues table not found — apply docs/database/maintenance_issues.sql");
      return [];
    }
    throw error;
  }
}

async function fetchOperations(): Promise<Operations> {
  const issuesPromise = fetchIssuesSafely(); // runs in parallel with the queries below

  // 1. Fetch Units
  const { data: unitsData, error: unitsError } = await supabase
    .from("units")
    .select("*")
    .order("name");

  if (unitsError) throw unitsError;

  // 2. Fetch Tasks (with joined Staff name)
  const { data: tasksData, error: tasksError } = await supabase
    .from("housekeeping_tasks")
    .select(`*, assignee:staff(full_name)`)
    .order("created_at", { ascending: false });

  if (tasksError) throw tasksError;

  // 3. Map DB to UI format. New columns (phase2_housekeeping.sql) may be absent until it is applied.
  // Retired rooms (active = false) are off the board, the counts and housekeeping
  const units: OperationalUnit[] = (unitsData || []).filter(u => (u as { active?: boolean | null }).active !== false).map(u => ({
    id: u.id,
    name: u.name,
    type: u.type,
    status: unitStatusFromDb(u.status),
    context: u.block_reason ?? (u.status === "ready" ? "Available for sale tonight" : "Currently in use"),
    floor: Number(u.floor ?? 1),
    capacity: Number(u.capacity ?? 2),
    amenities: [],
    accessible: false,
    keys: Number(u.keys ?? 0),
    keyGuest: u.key_guest ?? undefined,
    lostKey: u.lost_key ?? undefined,
    blockedAt: u.blocked_at ?? undefined,
    blockReason: u.block_reason ?? undefined,
  }));

  const tasks: CleaningTask[] = (tasksData || []).map(t => ({
    id: t.id,
    unitId: t.unit_id,
    type: formatStatus(t.type) as CleaningTask["type"],
    status: formatStatus(t.status) as CleaningTask["status"],
    assignee: t.assignee?.full_name,
    priority: t.priority,
    created: t.created_at,
    assigned: t.assigned_at ?? undefined,
    started: t.started_at ?? undefined,
    completed: t.completed_at,
    checks: Array.isArray(t.checklist) && t.checklist.length > 0
      ? t.checklist
      : [false, false, false, false, false, false],
    itemNotes: Array.isArray(t.item_notes) && t.item_notes.length > 0 ? t.item_notes : Array(6).fill(""),
    // Photos are not stored yet (no storage bucket); the photo control is disabled
    itemPhotos: Array.from({ length: 6 }, () => []),
    notes: Array.isArray(t.notes) ? t.notes : [],
    photos: [],
    activity: Array.isArray(t.activity) ? t.activity : [],
  }));

  const issues = await issuesPromise;

  // Work still waiting on this phone is shown on top, so a refresh never undoes the screen.
  await loadQueue();
  return overlayPending({ units, tasks, issues, inspectionRequired: false }, mine(getQueue(), currentStaffId()));
}

export function useOperations() {
  const client = useQueryClient();
  useEffect(() => {
    setQueueUser(currentStaffId());
    setQueueEvents({
      onSent: (entry, outcome) => {
        void client.invalidateQueries({ queryKey: operationsKey });
        if (entry.kind !== "task") void client.invalidateQueries({ queryKey: ["issue-photos"] });
        if (entry.kind === "report") toast.success("Fault sent to maintenance", { description: entry.label });
        if (outcome.skipped?.length) toast.error("A photo was not kept.", { description: outcome.skipped[0] });
      },
      onRefused: (entry, message) => {
        void client.invalidateQueries({ queryKey: operationsKey });
        toast.error(entry.kind === "task" ? "Your change was not kept." : "This could not be sent.", {
          description: message,
          duration: 12000,
        });
      },
    });
    startQueue();
  }, [client]);
  return useQuery({ 
    queryKey: operationsKey, 
    queryFn: fetchOperations, 
    refetchInterval: 5000 
  });
}

export function useSave() {
  const client = useQueryClient();
  
  const mutation = useMutation({
    networkMode: "always",
    mutationFn: async ({ next, previous }: { next: Operations; previous: Operations | undefined }) => {
      if (!previous) return { next, queued: false };

      // Starting, ticking, notes and finishing go through the phone's waiting list: shown at once,
      // sent in order with a request id the server remembers (safe to repeat), and kept on the
      // phone while there is no signal. Anything else needs signal and is sent straight away.
      const issueSteps = planIssueSteps(next, previous);
      const taskSteps = planSave(next, previous);
      const staffId = currentStaffId();
      if (!issueSteps.length && staffId) {
        await loadQueue();
        const now = Date.now();
        const entries = stepsToEntries(taskSteps, previous, {
          staffId,
          now,
          seqFrom: newSeq(now),
          newId: () => crypto.randomUUID(),
        });
        if (entries && queueUsable()) {
          try {
            await enqueue(entries);
            return { next, queued: true };
          } catch {
            // storage full or blocked: send straight away below
          }
        }
        if (entries && !warnedNoStorage) {
          warnedNoStorage = true;
          toast.warning("This phone cannot keep work without signal.", {
            description: "Stay where there is signal until each change says it is saved.",
            duration: 10000,
          });
        }
      }

      // Every edit becomes one database function call (see save-plan.ts and issue-plan.ts); the
      // browser never writes these tables directly. Issues go first: blocking or returning a unit
      // to sale is done by the issue function itself, so the matching unit step is skipped.
      // Stops at the first failure so the screen can roll back and say why.
      const covered = unitsCoveredByIssueSteps(issueSteps);
      for (const step of issueSteps) await runIssueStep(step);
      for (const step of taskSteps) {
        if (step.op === "unit" && covered.has(step.unitId)) continue;
        await runStep(step);
      }

      return { next, queued: false };
    },
    onMutate: async ({ next }) => {
      await client.cancelQueries({ queryKey: operationsKey });
      const previous = client.getQueryData<Operations>(operationsKey);
      client.setQueryData(operationsKey, next);
      return { previous };
    },
    onError: (error: Error, _variables, context) => {
      if (context?.previous) client.setQueryData(operationsKey, context.previous);
      toast.error("Changes could not be saved.", { description: friendlyError(error) });
    },
    onSettled: () => client.invalidateQueries({ queryKey: operationsKey }),
  });

  return {
    saving: mutation.isPending,
    save: (next: Operations, message: string, undo = true) => {
      const previous = client.getQueryData<Operations>(operationsKey);
      mutation.mutate({ next, previous }, {
        onSuccess: ({ queued }) =>
          toast.success(message, {
            duration: 4000,
            ...(queued && typeof navigator !== "undefined" && !navigator.onLine ? { description: WAITING_WORDS } : {}),
            action:
              undo && previous
                ? {
                    label: "Undo",
                    onClick: () => mutation.mutate({ next: previous, previous: next }),
                  }
                : undefined,
          }),
      });
    },
  };
}

/** One interval per page; every timer receives this shared timestamp. */
export function usePageClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const update = () => {
      if (timer) clearInterval(timer);
      timer = undefined;
      if (!document.hidden) {
        setNow(Date.now());
        timer = setInterval(() => setNow(Date.now()), 1000);
      }
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return now;
}

export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}