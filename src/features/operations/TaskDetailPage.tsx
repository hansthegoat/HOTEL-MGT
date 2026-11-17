import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { Avatar } from "@/components/layout/UserMenu";
import { getStaff } from "@/lib/auth";
import { applyTask, isManager, type CleaningTask } from "@/lib/operations";
import { formatDate } from "@/lib/utils";
import { useOperations, useSave, usePageClock } from "./use-operations";
import {
  Checklist,
  Section,
  QueryState,
  OperationalPill,
  AssignDialog,
  ConfirmDialog,
  Timer,
  Activity,
  NoItems,
  Saving,
  UnitStatusPill,
} from "@/components/operations/Primitives";
import { PhotoUploader } from "@/components/operations/PhotoUploader";
export function TaskDetailPage({ id, embedded = false }: { id: string; embedded?: boolean }) {
  const q = useOperations();
  const data = q.data;
  const staff = getStaff();
  const { save, saving } = useSave();
  const now = usePageClock();
  const [reassign, setReassign] = useState(false);
  const [cancel, setCancel] = useState(false);
  const task = data?.tasks.find(
    (t) => t.id === id && (isManager(staff.role) || t.assignee === staff.name),
  );
  const unit = data?.units.find((u) => u.id === task?.unitId);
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
      return;
    }
    if (task.status === "In Progress") {
      if (!task.checks.every(Boolean)) return;
      update({ status: "Cleaned", completed: new Date().toISOString() }, "Task completed");
      return;
    }
    update({ status: "In Progress", started: new Date().toISOString() }, "Cleaning started");
  };
  const label = !task?.assignee
    ? "Assign to me"
    : task.status === "In Progress"
      ? "Complete"
      : task.status === "Cleaned"
        ? "Mark ready"
        : "Start";
  return (
    <>
      <QueryState loading={q.isPending} error={q.isError} retry={() => q.refetch()}>
        {!task || !unit ? (
          <EmptyState
            icon={Sparkles}
            title="Task not found"
            action={
              <Button asChild variant="ghost">
                <Link
                  to={staff.role === "Housekeeping" ? "/housekeeping/my-tasks" : "/housekeeping"}
                >
                  Back to tasks
                </Link>
              </Button>
            }
          />
        ) : (
          <>
            {!embedded && (
              <PageHeader
                title={unit.name}
                subtitle={`${task.id} · ${task.type} clean`}
                actions={<Saving saving={saving} />}
              />
            )}
            <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
              <div className="min-w-0">
                <Section title="Task">
                  <div className="flex flex-wrap items-center gap-2">
                    <OperationalPill status={task.type} />
                    <OperationalPill status={task.status} />
                    <Timer
                      started={task.status === "In Progress" ? task.started : undefined}
                      now={now}
                    />
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                    {[
                      ["Created", task.created],
                      ["Assigned", task.assigned],
                      ["Started", task.started],
                      ["Completed", task.completed],
                    ].map(([label, at]) => (
                      <div key={label}>
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd className="num mt-1">
                          {at
                            ? `${formatDate(new Date(at))} ${new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`
                            : "—"}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-4 flex items-center gap-2">
                    <Avatar name={task.assignee ?? "Unassigned"} />
                    <span>{task.assignee ?? "Unassigned"}</span>
                    <Button variant="ghost" onClick={() => setReassign(true)}>
                      Reassign
                    </Button>
                  </div>
                </Section>
                <Section title="Checklist">
                  <Checklist
                    full
                    checks={task.checks}
                    disabled={task.status === "Cancelled" || task.status === "Ready"}
                    onChange={(checks) => update({ checks }, "Checklist updated")}
                    itemNotes={task.itemNotes}
                    onNote={(i, text) => {
                      if (text !== task.itemNotes[i])
                        update(
                          { itemNotes: task.itemNotes.map((n, j) => (j === i ? text : n)) },
                          "Item note saved",
                        );
                    }}
                    itemPhotos={task.itemPhotos}
                    onPhotos={(i, p) =>
                      update(
                        { itemPhotos: task.itemPhotos.map((photos, j) => (j === i ? p : photos)) },
                        "Item photos saved",
                      )
                    }
                  />
                </Section>
                <Section title="Notes">
                  {task.notes.map((n, i) => (
                    <div key={i} className="mb-4">
                      <p className="whitespace-pre-wrap text-[13px]">{n.text}</p>
                      <p className="num mt-1 text-xs text-muted-foreground">
                        {n.author} · {formatDate(new Date(n.at))}
                      </p>
                    </div>
                  ))}
                  <Textarea
                    aria-label="Task notes"
                    placeholder="Add a note"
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
                </Section>
                <Section title="Photos">
                  <PhotoUploader
                    photos={task.photos}
                    onChange={(photos) => update({ photos }, "Photos saved")}
                    comingSoon
                  />
                </Section>
                <Section title="Reported issues">
                  {data?.issues
                    .filter(
                      (i) => i.unitId === unit.id && new Date(i.created) >= new Date(task.created),
                    )
                    .map((i) => (
                      <div key={i.id} className="mb-3 flex flex-wrap items-center gap-2">
                        <span>{i.category}</span>
                        <OperationalPill status={i.status} />
                        {staff.role !== "Housekeeping" && (
                          <Button variant="link" asChild>
                            <Link to="/maintenance/$id" params={{ id: i.id }}>
                              View issue
                            </Link>
                          </Button>
                        )}
                      </div>
                    ))}
                  {!data?.issues.some(
                    (i) => i.unitId === unit.id && new Date(i.created) >= new Date(task.created),
                  ) && <NoItems title="No issues reported" />}
                </Section>
              </div>
              <aside className="min-w-0">
                <Section title="Unit summary">
                  <p className="mb-2 font-medium">{unit.name}</p>
                  <UnitStatusPill status={unit.status} />
                  {unit.guest && <p className="mt-3 text-muted-foreground">{unit.guest}</p>}
                  <Button variant="link" className="mt-3" asChild>
                    <Link to="/units/$id" params={{ id: unit.id }}>
                      View unit
                    </Link>
                  </Button>
                </Section>
                <Section title="Actions">
                  <div className="flex flex-col gap-2">
                    <Button
                      className="min-h-11"
                      disabled={
                        ["Ready", "Cancelled"].includes(task.status) ||
                        (task.status === "In Progress" && !task.checks.every(Boolean)) ||
                        (task.status === "Cleaned" &&
                          data?.inspectionRequired &&
                          !isManager(staff.role))
                      }
                      onClick={primary}
                    >
                      {label}
                    </Button>
                    <Button variant="ghost" onClick={() => setReassign(true)}>
                      Reassign
                    </Button>
                    {data?.inspectionRequired && (
                      <Button
                        variant="ghost"
                        onClick={() => update({ status: "Cleaned" }, "Added to inspection queue")}
                      >
                        Add to inspection queue
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      className="text-danger"
                      onClick={() => setCancel(true)}
                      disabled={task.status === "Cancelled"}
                    >
                      Cancel task
                    </Button>
                  </div>
                </Section>
                <Section title="Activity">
                  <Activity events={task.activity} />
                </Section>
              </aside>
            </div>
          </>
        )}
      </QueryState>
      <AssignDialog
        open={reassign}
        onClose={() => setReassign(false)}
        onAssign={(assignee) =>
          update(
            {
              assignee,
              status:
                (task?.status ?? "Assigned") === "Unassigned"
                  ? "Assigned"
                  : (task?.status ?? "Assigned"),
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
    </>
  );
}
