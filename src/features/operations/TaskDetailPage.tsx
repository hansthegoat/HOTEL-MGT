import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, BrushCleaning, StickyNote, Wrench, Camera, Users, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Panel } from "@/components/dashboard/Dashboard";
import { RoomOpening } from "@/components/shared/RoomOpening";
import { Avatar } from "@/components/layout/UserMenu";
import { getStaff } from "@/lib/auth";
import { applyTask, isManager, checklistLabels, type CleaningTask } from "@/lib/operations";
import { formatDate, cn } from "@/lib/utils";
import { useOperations, useSave, usePageClock } from "./use-operations";
import {
  OperationalPill,
  AssignDialog,
  ConfirmDialog,
  Timer,
  Activity,
  NoItems,
  Saving,
} from "@/components/operations/Primitives";
import { PhotoUploader } from "@/components/operations/PhotoUploader";
import { WaitingBadge } from "@/components/operations/Waiting";
import { useQueue } from "@/lib/offline/use-queue";
import { waitingTaskIds } from "@/lib/offline/queue-logic";
import { BIG_BUTTON, KIND, TAP, TickBox, SuccessCheck, openingFor } from "./phone-parts";

export function TaskDetailPage({ id, embedded = false }: { id: string; embedded?: boolean }) {
  const q = useOperations();
  const data = q.data;
  const staff = getStaff();
  const { save, saving } = useSave();
  const now = usePageClock();
  const navigate = useNavigate();
  const [reassign, setReassign] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [noteOpen, setNoteOpen] = useState<number[]>([]);
  const [finished, setFinished] = useState<"clean" | "ready" | null>(null);
  const waitingHere = waitingTaskIds(useQueue()).has(id);
  const task = data?.tasks.find(
    (t) => t.id === id && (isManager(staff.role) || t.assignee === staff.name),
  );
  const unit = data?.units.find((u) => u.id === task?.unitId);
  const housekeeper = staff.role === "Housekeeping";
  const backTo = housekeeper ? "/housekeeping/my-tasks" : "/housekeeping";

  // After the success moment, a housekeeper goes straight back to the list of rooms.
  useEffect(() => {
    if (!finished || embedded || !housekeeper) return;
    const t = setTimeout(() => navigate({ to: "/housekeeping/my-tasks" }), 2200);
    return () => clearTimeout(t);
  }, [finished, embedded, housekeeper, navigate]);

  const update = (patch: Partial<CleaningTask>, message: string, undo = true) => {
    if (!data || !task) return;
    save(
      applyTask(data, {
        ...task,
        ...patch,
        activity: [
          ...task.activity,
          { text: `${message} · ${staff.name}`, at: new Date().toISOString() },
        ],
      }),
      message,
      undo,
    );
  };
  const primary = () => {
    if (!task) return;
    if (!task.assignee) {
      update(
        { assignee: staff.name, status: "Assigned", assigned: new Date().toISOString() },
        "Task assigned",
      );
      return;
    }
    if (task.status === "Cleaned") {
      update({ status: "Ready" }, "Unit marked ready");
      setFinished("ready");
      return;
    }
    if (task.status === "In Progress") {
      if (!task.checks.every(Boolean)) return;
      update({ status: "Cleaned", completed: new Date().toISOString() }, "Task completed");
      setFinished("clean");
      return;
    }
    update({ status: "In Progress", started: new Date().toISOString() }, "Cleaning started");
  };

  if (q.isError)
    return (
      <ErrorAlert
        message="This room could not be loaded. Check the signal and try again."
        onRetry={() => q.refetch()}
      />
    );
  if (q.isPending)
    return (
      <div role="status" aria-label="Loading the room" className="mx-auto max-w-[640px] space-y-3">
        <Skeleton className="h-36 rounded-2xl" />
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-[68px] rounded-2xl" />
        ))}
      </div>
    );
  if (!task || !unit)
    return (
      <EmptyState
        icon={BrushCleaning}
        title="Room job not found"
        action={
          <Button asChild variant="ghost">
            <Link to={backTo}>Back to my rooms</Link>
          </Button>
        }
      />
    );

  const total = task.checks.length;
  const done = task.checks.filter(Boolean).length;
  const all = done === total;
  const locked = task.status === "Cancelled" || task.status === "Ready";
  const waitingCheck =
    task.status === "Cleaned" && Boolean(data?.inspectionRequired) && !isManager(staff.role);
  const label = !task.assignee
    ? "Assign to me"
    : task.status === "In Progress"
      ? "Room is clean"
      : task.status === "Cleaned"
        ? waitingCheck
          ? "Waiting for a check"
          : "Mark room ready"
        : "Start cleaning";
  const disabled = (task.status === "In Progress" && !all) || waitingCheck;
  const hint =
    task.status === "In Progress" && !all
      ? `${total - done} ${total - done === 1 ? "job" : "jobs"} left. Tick them all to finish.`
      : task.status === "Cleaned"
        ? "Cleaned. Waiting for the room to be marked ready."
        : null;
  const issues = (data?.issues ?? []).filter(
    (i) => i.unitId === unit.id && new Date(i.created) >= new Date(task.created),
  );

  return (
    <div className="mx-auto max-w-[640px] lg:max-w-[1040px]">
      {!embedded && (
        <Link
          to={backTo}
          className={cn(
            "-ml-2 mb-3 inline-flex h-11 items-center gap-1 rounded-xl px-2 text-[15px] font-semibold text-muted-foreground active:bg-hover",
            TAP,
          )}
        >
          <ChevronLeft className="size-5" aria-hidden />
          {housekeeper ? "My rooms" : "All cleaning"}
        </Link>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr] lg:items-start">
        <div className="min-w-0 space-y-4">
          <section className="rounded-2xl bg-card p-4 shadow-sm ring-1 ring-border">
            <div className="flex items-center gap-4">
              <RoomOpening state={openingFor(task, unit.status)} size={64} />
              <div className="min-w-0 flex-1">
                <h1 className="font-display text-[32px] leading-none font-extrabold">{unit.name}</h1>
                <p className="mt-1.5 text-[15px] font-semibold">
                  {KIND[task.type].title}
                </p>
                <p className="text-[14px] text-muted-foreground">{KIND[task.type].line}</p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <Timer
                  started={task.status === "In Progress" ? task.started : undefined}
                  now={now}
                />
                <Saving saving={saving} />
              </div>
            </div>
            {waitingHere && <WaitingBadge className="mt-3" />}
            <div className="mt-4">
              <p className="flex items-baseline justify-between">
                <span className="font-display text-[22px] font-extrabold tabular-nums">
                  {done} of {total} done
                </span>
                {all && <span className="text-[14px] font-bold text-[var(--verd)]">All done</span>}
              </p>
              <div className="mt-2 flex gap-1.5" aria-hidden>
                {task.checks.map((c, i) => (
                  <span
                    key={i}
                    className={cn(
                      "h-2 flex-1 rounded-full transition-colors duration-200 ease-out",
                      c ? "bg-[var(--verd)]" : "bg-hover",
                    )}
                  />
                ))}
              </div>
            </div>
          </section>

          <ul className="space-y-2.5" aria-label="Cleaning checklist">
            {checklistLabels.map((text, i) => {
              const checked = Boolean(task.checks[i]);
              const note = task.itemNotes[i] ?? "";
              const showNote = noteOpen.includes(i) || note.length > 0;
              return (
                <li
                  key={text}
                  className={cn(
                    "rounded-2xl shadow-sm ring-1 ring-border transition-colors duration-200 ease-out",
                    checked ? "bg-[#f0f9f4]" : "bg-card",
                  )}
                >
                  <div className="flex items-stretch">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      disabled={locked}
                      onClick={() =>
                        update(
                          { checks: task.checks.map((c, j) => (j === i ? !c : c)) },
                          "Checklist updated",
                        )
                      }
                      className={cn(
                        "flex min-h-[68px] min-w-0 flex-1 items-center gap-4 rounded-2xl px-4 py-3 text-left transition-transform duration-150 ease-out active:scale-[0.98] disabled:opacity-70",
                        TAP,
                      )}
                    >
                      <TickBox checked={checked} />
                      <span
                        className={cn(
                          "text-[17px] leading-snug font-semibold",
                          checked && "text-foreground/60",
                        )}
                      >
                        {text}
                      </span>
                    </button>
                    {!locked && (
                      <button
                        type="button"
                        aria-label={`Add a note for ${text}`}
                        aria-expanded={showNote}
                        onClick={() => setNoteOpen((o) => (o.includes(i) ? o : [...o, i]))}
                        className={cn(
                          "flex w-14 shrink-0 items-center justify-center rounded-r-2xl transition-transform duration-150 ease-out active:scale-90",
                          note ? "text-[var(--ochre-ink)]" : "text-muted-foreground",
                          TAP,
                        )}
                      >
                        <StickyNote className="size-5" aria-hidden />
                      </button>
                    )}
                  </div>
                  {!locked && showNote && (
                    <div className="px-4 pb-3">
                      <Input
                        aria-label={`Note for ${text}`}
                        placeholder="Write a short note"
                        defaultValue={note}
                        autoFocus={!note}
                        className="h-11 bg-card text-[16px]"
                        onBlur={(e) => {
                          if (e.target.value !== (task.itemNotes[i] ?? ""))
                            update(
                              {
                                itemNotes: task.itemNotes.map((n, j) =>
                                  j === i ? e.target.value : n,
                                ),
                              },
                              "Item note saved",
                            );
                        }}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          <Panel title="Report a problem" icon={Wrench}>
            <p className="mb-3 text-[15px] text-muted-foreground">
              Found something broken in this room? Tell maintenance.
            </p>
            <Button asChild variant="outline" className={cn(BIG_BUTTON, "h-12 text-[16px]")}>
              <Link to="/maintenance/new" search={{ unit: unit.id }}>
                Report a fault
              </Link>
            </Button>
            {issues.length > 0 ? (
              <ul className="mt-4 space-y-2">
                {issues.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-2 text-[15px]">
                    <span className="font-semibold">{i.category}</span>
                    <OperationalPill status={i.status} />
                    {!housekeeper && (
                      <Button variant="link" asChild>
                        <Link to="/maintenance/$id" params={{ id: i.id }}>
                          View issue
                        </Link>
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-3">
                <NoItems title="No faults reported" />
              </div>
            )}
          </Panel>
        </div>

        <aside className="min-w-0 space-y-4">
          <Panel title="Notes" icon={StickyNote}>
            {task.notes.map((n, i) => (
              <div key={i} className="mb-4">
                <p className="text-[15px] whitespace-pre-wrap">{n.text}</p>
                <p className="num mt-1 text-xs text-muted-foreground">
                  {n.author} · {formatDate(new Date(n.at))}
                </p>
              </div>
            ))}
            <Textarea
              aria-label="Task notes"
              placeholder="Add a note"
              className="text-[16px]"
              onBlur={(e) => {
                if (e.target.value.trim()) {
                  update(
                    {
                      notes: [
                        ...task.notes,
                        {
                          text: e.target.value.trim(),
                          author: staff.name,
                          at: new Date().toISOString(),
                        },
                      ],
                    },
                    "Note saved",
                  );
                  e.target.value = "";
                }
              }}
            />
          </Panel>
          <Panel title="Photos" icon={Camera}>
            <PhotoUploader
              photos={task.photos}
              onChange={(photos) => update({ photos }, "Photos saved")}
              comingSoon
            />
          </Panel>
          <Panel title="More" icon={MoreHorizontal}>
            <div className="flex items-center gap-3">
              <Avatar name={task.assignee ?? "Unassigned"} />
              <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">
                {task.assignee ?? "Unassigned"}
              </span>
              <OperationalPill status={task.status} />
            </div>
            <div className="mt-3 flex flex-col gap-1">
              <Button
                variant="ghost"
                className={cn("h-11 justify-start", TAP)}
                onClick={() => setReassign(true)}
              >
                <Users aria-hidden /> Give to someone else
              </Button>
              {data?.inspectionRequired && (
                <Button
                  variant="ghost"
                  className={cn("h-11 justify-start", TAP)}
                  onClick={() => update({ status: "Cleaned" }, "Added to inspection queue")}
                >
                  Send for a check
                </Button>
              )}
              {!housekeeper && (
                <Button variant="link" className="h-11 justify-start" asChild>
                  <Link to="/units/$id" params={{ id: unit.id }}>
                    View room
                  </Link>
                </Button>
              )}
              <Button
                variant="ghost"
                className={cn("h-11 justify-start text-danger", TAP)}
                onClick={() => setCancel(true)}
                disabled={task.status === "Cancelled"}
              >
                Cancel this job
              </Button>
            </div>
            <h3 className="mt-5 mb-3 text-[13px] font-bold text-muted-foreground">What happened</h3>
            <Activity events={task.activity} />
          </Panel>
        </aside>
      </div>

      {!locked ? (
        <div
          className={cn(
            "sticky z-20 -mx-4 mt-5 border-t border-border bg-background px-4 pt-3 pb-3 md:mx-0 md:rounded-2xl md:border",
            embedded ? "bottom-0" : "bottom-[calc(56px+env(safe-area-inset-bottom))] md:bottom-4",
          )}
        >
          {hint && <p className="mb-2 text-center text-[14px] text-muted-foreground">{hint}</p>}
          <Button
            className={cn(
              BIG_BUTTON,
              task.status === "In Progress" && all && "bg-[var(--verd)] hover:bg-[var(--verd-hover)]",
            )}
            disabled={disabled}
            onClick={primary}
          >
            {label}
          </Button>
        </div>
      ) : (
        <p className="mt-5 rounded-2xl bg-card p-4 text-center text-[15px] font-semibold shadow-sm ring-1 ring-border">
          {task.status === "Ready" ? "This room is ready." : "This job was cancelled."}
        </p>
      )}

      {finished && (
        <div
          role="status"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-background px-6 text-center"
        >
          <SuccessCheck />
          <div>
            <p className="font-display text-[30px] leading-tight font-extrabold">
              {unit.name} is {finished === "clean" ? "clean" : "ready"}
            </p>
            <p className="mt-2 text-[16px] text-muted-foreground">
              {finished === "clean" && data?.inspectionRequired
                ? "Well done. It now waits for a check."
                : "Well done."}
            </p>
          </div>
          <Button
            variant="outline"
            className={cn(BIG_BUTTON, "max-w-xs")}
            onClick={() => {
              setFinished(null);
              if (!embedded && housekeeper) navigate({ to: "/housekeeping/my-tasks" });
            }}
          >
            {housekeeper && !embedded ? "Back to my rooms" : "Close"}
          </Button>
        </div>
      )}

      <AssignDialog
        open={reassign}
        onClose={() => setReassign(false)}
        onAssign={(assignee) =>
          update(
            {
              assignee,
              status: task.status === "Unassigned" ? "Assigned" : task.status,
              assigned: new Date().toISOString(),
            },
            "Task reassigned",
          )
        }
      />
      <ConfirmDialog
        open={cancel}
        onClose={() => setCancel(false)}
        title="Cancel cleaning task?"
        onConfirm={() => update({ status: "Cancelled" }, "Task cancelled", false)}
      />
    </div>
  );
}
