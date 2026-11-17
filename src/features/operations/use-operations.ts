import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import type { Operations, OperationalUnit, CleaningTask, MaintenanceIssue } from "@/lib/operations";
import { getIssues, updateIssue, unitStatusFromDb, toDb } from "@/lib/api/maintenance";

export const operationsKey = ["operations"] as const;

// Helper to convert "in_progress" to "In Progress"
const formatStatus = (s: string) => s.split("_").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
const toDbStatus = toDb;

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

  // 3. Map DB to UI format
  const units: OperationalUnit[] = (unitsData || []).map(u => ({
    id: u.id,
    name: u.name,
    type: u.type,
    status: unitStatusFromDb(u.status),
    context: u.status === "ready" ? "Available for sale tonight" : "Currently in use",
    floor: 1,
    capacity: 2,
    amenities: [],
    accessible: false,
    keys: 0,
  }));

  const tasks: CleaningTask[] = (tasksData || []).map(t => ({
    id: t.id,
    unitId: t.unit_id,
    type: formatStatus(t.type) as CleaningTask["type"],
    status: formatStatus(t.status) as CleaningTask["status"],
    assignee: t.assignee?.full_name,
    priority: t.priority,
    created: t.created_at,
    completed: t.completed_at,
    checks: Array.isArray(t.checklist) && t.checklist.length > 0 
      ? t.checklist 
      : [false, false, false, false, false, false],
    itemNotes: [],
    itemPhotos: [],
    notes: [],
    photos: [],
    activity: [],
  }));

  const issues = await issuesPromise;

  return {
    units,
    tasks,
    issues,
    inspectionRequired: false,
  };
}

export function useOperations() {
  return useQuery({ 
    queryKey: operationsKey, 
    queryFn: fetchOperations, 
    refetchInterval: 5000 
  });
}

export function useSave() {
  const client = useQueryClient();
  
  const mutation = useMutation({
    mutationFn: async ({ next, previous }: { next: Operations; previous: Operations | undefined }) => {
      if (!previous) return next;

      // 1. Diff & Update Tasks
      for (const task of next.tasks) {
        const oldTask = previous.tasks.find((t) => t.id === task.id);
        if (oldTask && (oldTask.status !== task.status || oldTask.assignee !== task.assignee)) {
          
          const { error } = await supabase.from("housekeeping_tasks").update({ 
            status: toDbStatus(task.status),
            completed_at: (task.status === "Ready" || task.status === "Cleaned") ? new Date().toISOString() : null
          }).eq("id", task.id);

          if (error) throw error;
        }
      }

      // 2. Diff & Update Units
      for (const unit of next.units) {
        const oldUnit = previous.units.find((u) => u.id === unit.id);
        if (oldUnit && oldUnit.status !== unit.status) {
          
          const { error } = await supabase.from("units").update({ 
            status: toDbStatus(unit.status) 
          }).eq("id", unit.id);

          if (error) throw error;
        }
      }

      // 3. Diff & Update Issues (new issues are created via reportIssue(), not here)
      for (const issue of next.issues) {
        const oldIssue = previous.issues.find((i) => i.id === issue.id);
        if (oldIssue && JSON.stringify(oldIssue) !== JSON.stringify(issue)) {
          await updateIssue(issue);
        }
      }

      return next;
    },
    onMutate: async ({ next }) => {
      await client.cancelQueries({ queryKey: operationsKey });
      const previous = client.getQueryData<Operations>(operationsKey);
      client.setQueryData(operationsKey, next);
      return { previous };
    },
    onError: (error: Error, _variables, context) => {
      if (context?.previous) client.setQueryData(operationsKey, context.previous);
      toast.error("Changes could not be saved.", { description: error.message });
    },
    onSettled: () => client.invalidateQueries({ queryKey: operationsKey }),
  });

  return {
    saving: mutation.isPending,
    save: (next: Operations, message: string, undo = true) => {
      const previous = client.getQueryData<Operations>(operationsKey);
      mutation.mutate({ next, previous }, {
        onSuccess: () =>
          toast.success(message, {
            duration: 4000,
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