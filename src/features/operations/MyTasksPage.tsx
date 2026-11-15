import { useState } from "react";
import { CheckCircle, Clock } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { UserMenu } from "@/components/layout/UserMenu";
import { getStaff } from "@/lib/auth";
import { applyTask, type CleaningTask } from "@/lib/operations";
import { useOperations, useSave, usePageClock, useOnline } from "./use-operations";
import { QueryState, AssignDialog, Saving } from "@/components/operations/Primitives";
import { TaskCard } from "@/components/operations/TaskCard";
import { TaskDetailPage } from "./TaskDetailPage";
export function MyTasksPage() {
  const q = useOperations();
  const data = q.data;
  const staff = getStaff();
  const name = staff.role === "Manager" ? "Abena Frimpong" : staff.name;
  const { save, saving } = useSave();
  const now = usePageClock();
  const online = useOnline();
  const [detail, setDetail] = useState("");
  const [assign, setAssign] = useState("");
  const tasks =
    data?.tasks.filter((t) => t.assignee === name && !["Ready", "Cancelled"].includes(t.status)) ??
    [];
  const update = (id: string, patch: Partial<CleaningTask>, message: string) => {
    if (!data) return;
    const task = data.tasks.find((t) => t.id === id);
    if (!task) return;
    save(
      applyTask(data, {
        ...task,
        ...patch,
        activity: [...task.activity, { text: message, at: new Date().toISOString() }],
      }),
      message,
    );
  };
  const hour = new Date().getHours();
  return (
    <div className="mx-auto max-w-[640px]">
      {!online && (
        <div className="sticky top-0 z-20 mb-4 flex gap-2 border border-warning/20 bg-warning/10 p-3 text-[13px] text-warning">
          <Clock className="size-4 shrink-0" />
          You're offline. Changes will sync when you reconnect.
        </div>
      )}
      <header className="sticky top-0 z-10 mb-6 flex items-center justify-between gap-3 bg-background py-3">
        <div>
          <h1 className="font-serif text-2xl">
            Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, {name.split(" ")[0]}
          </h1>
          <p className="mt-1 text-[13px] text-muted-foreground tabular-nums">
            {tasks.length} tasks · {tasks.filter((t) => t.priority).length} priority
          </p>
          <Saving saving={saving} />
        </div>
        <UserMenu variant="avatar" />
      </header>
      <QueryState loading={q.isPending} error={q.isError} retry={() => q.refetch()} view="phone">
        {tasks.map((t) => (
          <TaskCard
            key={t.id}
            task={t}
            variant="phone"
            now={now}
            unitName={data?.units.find((u) => u.id === t.unitId)?.name ?? t.unitId}
            inspection={data?.inspectionRequired ?? false}
            offline={!online}
            onUpdate={(patch, m) => update(t.id, patch, m)}
            onOpen={() => setDetail(t.id)}
            onReassign={() => setAssign(t.id)}
          />
        ))}
        {!tasks.length && (
          <div className="flex min-h-[55dvh] flex-col items-center justify-center text-center">
            <CheckCircle className="size-12 text-muted-foreground" strokeWidth={1.5} />
            <h2 className="mt-5 font-serif text-2xl">All caught up</h2>
            <p className="mt-2 text-muted-foreground">No tasks assigned to you right now.</p>
          </div>
        )}
      </QueryState>
      <AssignDialog
        open={Boolean(assign)}
        onClose={() => setAssign("")}
        onAssign={(assignee) => update(assign, { assignee }, "Task reassigned")}
      />
      <Sheet open={Boolean(detail)} onOpenChange={(o) => !o && setDetail("")}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-[860px]">
          <SheetHeader>
            <SheetTitle>Cleaning task</SheetTitle>
            <SheetDescription>{detail}</SheetDescription>
          </SheetHeader>
          <div className="mt-5">{detail && <TaskDetailPage id={detail} embedded />}</div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
