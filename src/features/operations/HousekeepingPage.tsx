import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { BrushCleaning, ChevronRight, ListChecks, SlidersHorizontal, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { taskStatuses, applyTask, isManager, type CleaningTask } from "@/lib/operations";
import { getStaff } from "@/lib/auth";
import { KIND, TAP } from "./phone-parts";
import { useOperations, useSave, usePageClock } from "./use-operations";
import {
  QueryState,
  Segments,
  AssignDialog,
  DataTable,
  OperationalPill,
  RelativeTime,
  Saving,
  Field,
  staffNames,
} from "@/components/operations/Primitives";
import { OperationalBoard } from "@/components/operations/OperationalBoard";
import { TaskCard } from "@/components/operations/TaskCard";
import { TaskDetailPage } from "./TaskDetailPage";

const VIEW_KEY = "hk_view";
const PHONE = 768;
function savedView(): string | null {
  try {
    const v = window.localStorage.getItem(VIEW_KEY);
    return v === "Board" || v === "List" ? v : null;
  } catch {
    return null;
  }
}
/** True below md. Read at once (the shell renders on the client) and kept in step with resizes. */
function usePhone() {
  const [phone, setPhone] = useState(
    () => typeof window !== "undefined" && window.innerWidth < PHONE,
  );
  useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${PHONE - 1}px)`);
    const onChange = () => setPhone(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
  return phone;
}

/** Phones: one list grouped by status; each row opens the task. */
function PhoneTaskList({
  tasks,
  unitName,
  onOpen,
}: {
  tasks: CleaningTask[];
  unitName: (t: CleaningTask) => string;
  onOpen: (id: string) => void;
}) {
  return (
    <div className="space-y-5">
      {taskStatuses.map((status) => {
        const group = tasks.filter((t) => t.status === status);
        if (!group.length) return null;
        const id = `hk-${status.replace(/\s+/g, "-").toLowerCase()}`;
        return (
          <section key={status} aria-labelledby={id}>
            <h2
              id={id}
              className="mb-2 flex items-center gap-2 px-1 font-display text-[17px] font-bold"
            >
              {status}
              <span className="num rounded-md bg-card px-1.5 py-0.5 text-[12px] font-semibold text-muted-foreground ring-1 ring-border">
                {group.length}
              </span>
            </h2>
            <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-border">
              {group.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(t.id)}
                    className={`flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-150 hover:bg-hover active:bg-hover ${TAP}`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-display text-[16px] font-bold">
                        {unitName(t)}
                      </span>
                      <span className="block text-[14px] text-muted-foreground">
                        {KIND[t.type].title} · {t.assignee ?? "Unassigned"}
                      </span>
                    </span>
                    {t.priority && (
                      <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold text-warning">
                        <span className="size-1.5 rounded-full bg-warning" />
                        Arrival today
                      </span>
                    )}
                    <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function HousekeepingPage() {
  const q = useOperations();
  const data = q.data;
  const { save, saving } = useSave();
  const now = usePageClock();
  // Assigning and creating work is for a manager or the owner; anyone else sees the work, not those controls.
  const manages = getStaff().roles.some(isManager);
  const phone = usePhone();
  // An explicit choice wins; otherwise phones get the list and wider screens the board.
  const [chosen, setChosen] = useState<string | null>(savedView);
  const view = chosen ?? (phone ? "List" : "Board");
  const setView = (v: string) => {
    setChosen(v);
    try {
      window.localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* private window: the choice lasts for this visit only */
    }
  };
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [assign, setAssign] = useState<string[]>([]);
  const [detail, setDetail] = useState("");
  const [create, setCreate] = useState(false);
  const [newUnit, setNewUnit] = useState("");
  const [newType, setNewType] = useState<CleaningTask["type"]>("Checkout");
  const [newAssignee, setNewAssignee] = useState("");
  const [newStatus, setNewStatus] = useState<CleaningTask["status"]>("Unassigned");
  const [priority, setPriority] = useState(false);
  const [sort, setSort] = useState("unit");
  const [reverse, setReverse] = useState(false);
  const tasks = (data?.tasks ?? [])
    .filter(
      (t) =>
        t.status !== "Cancelled" &&
        (data?.units
          .find((u) => u.id === t.unitId)
          ?.name.toLowerCase()
          .includes(search.toLowerCase()) ||
          t.assignee?.toLowerCase().includes(search.toLowerCase())),
    )
    .sort(
      (a, b) =>
        (sort === "unit"
          ? a.unitId.localeCompare(b.unitId)
          : sort === "status"
            ? a.status.localeCompare(b.status)
            : String(a.assignee ?? "").localeCompare(String(b.assignee ?? ""))) *
        (reverse ? -1 : 1),
    );
  const update = (id: string, patch: Partial<CleaningTask>, message: string) => {
    if (!data) return;
    const task = data.tasks.find((t) => t.id === id);
    if (!task) return;
    if (patch.status === "Unassigned") patch.assignee = undefined;
    if (patch.status === "Assigned" && !task.assignee && !patch.assignee) {
      setAssign([id]);
      return;
    }
    if (["Cleaned", "Ready"].includes(patch.status ?? "") && !task.checks.every(Boolean)) {
      import("sonner").then(({ toast }) => toast.error("Complete all six checklist items first"));
      return;
    }
    save(
      applyTask(data, {
        ...task,
        ...patch,
        activity: [...task.activity, { text: message, at: new Date().toISOString() }],
      }),
      message,
    );
  };
  const add = (status: string) => {
    setNewStatus(status as CleaningTask["status"]);
    setCreate(true);
  };
  const sortHead = (field: string, label: string) => (
    <Button
      variant="ghost"
      className="px-0"
      onClick={() => {
        setSort(field);
        setReverse(sort === field ? !reverse : false);
      }}
    >
      {label}
      {sort === field ? (reverse ? " ↓" : " ↑") : ""}
    </Button>
  );
  return (
    <>
      <PageHeader
        title="Housekeeping"
        subtitle={
          <span className="tabular-nums">
            {data?.tasks.filter((t) => !["Ready", "Cancelled"].includes(t.status)).length ?? 0}{" "}
            active tasks · {data?.tasks.filter((t) => t.status === "Unassigned").length ?? 0}{" "}
            unassigned
          </span>
        }
        actions={
          !manages ? (
            <Saving saving={saving} />
          ) : (
          <>
            <Saving saving={saving} />
            <Button variant="ghost" onClick={() => setFilters(!filters)}>
              <SlidersHorizontal />
              Filters
            </Button>
            <Button
              variant="secondary"
              onClick={() =>
                setAssign(
                  selected.length
                    ? selected
                    : (data?.tasks.filter((t) => t.status === "Unassigned").map((t) => t.id) ?? []),
                )
              }
            >
              Assign all
            </Button>
            <Button onClick={() => add("Unassigned")}>
              <Plus />
              New task
            </Button>
          </>
          )
        }
      />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" asChild>
          <Link to="/housekeeping/my-tasks">
            <ListChecks />
            My tasks
          </Link>
        </Button>
        <Segments values={["Board", "List"]} value={view} onChange={setView} />
      </div>
      {filters && (
        <input
          aria-label="Filter housekeeping tasks"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="mb-4 h-11 w-full max-w-sm rounded-lg border border-input bg-card px-3 text-base shadow-xs placeholder:text-subtle hover:border-foreground/25 focus-visible:border-[var(--shell)] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--shell)]/15 md:text-[15px]"
          placeholder="Filter unit or assignee"
        />
      )}
      {manages && selected.length > 0 && (
        <Button variant="secondary" className="mb-4" onClick={() => setAssign(selected)}>
          Assign {selected.length} selected
        </Button>
      )}
      <QueryState loading={q.isPending} error={q.isError} retry={() => q.refetch()} view={view}>
        {!tasks.length ? (
          <EmptyState
            icon={BrushCleaning}
            title="No housekeeping tasks"
            action={
              <div>
                <p className="mb-3 text-muted-foreground">
                  Tasks appear automatically at checkout.
                </p>
                {manages && <Button onClick={() => add("Unassigned")}>Create task</Button>}
              </div>
            }
          />
        ) : view === "Board" ? (
          <OperationalBoard
            statuses={taskStatuses}
            items={tasks}
            onMove={(id, status) =>
              update(
                id,
                {
                  status: status as CleaningTask["status"],
                  ...(status === "In Progress" ? { started: new Date().toISOString() } : {}),
                },
                `Task moved to ${status}`,
              )
            }
            {...(manages ? { onAdd: add } : {})}
            render={(t) => (
              <TaskCard
                task={t}
                unitName={data?.units.find((u) => u.id === t.unitId)?.name ?? t.unitId}
                now={now}
                onUpdate={(patch, m) => update(t.id, patch, m)}
                onOpen={() => setDetail(t.id)}
                onReassign={() => setAssign([t.id])}
              />
            )}
          />
        ) : phone ? (
          <PhoneTaskList
            tasks={tasks}
            unitName={(t) => data?.units.find((u) => u.id === t.unitId)?.name ?? t.unitId}
            onOpen={setDetail}
          />
        ) : (
          <DataTable
            headers={[
              ...(manages
                ? [
                    <input
                      key="select"
                      type="checkbox"
                      aria-label="Select all tasks"
                      checked={selected.length === tasks.length && tasks.length > 0}
                      onChange={(e) => setSelected(e.target.checked ? tasks.map((t) => t.id) : [])}
                    />,
                  ]
                : []),
              sortHead("unit", "Unit"),
              "Type",
              sortHead("assignee", "Assignee"),
              "Priority",
              "Started",
              "Duration",
              sortHead("status", "Status"),
              ...(manages ? [""] : []),
            ]}
          >
            {tasks.map((t) => (
              <tr key={t.id}>
                {manages && (
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Select ${t.id}`}
                      checked={selected.includes(t.id)}
                      onChange={(e) =>
                        setSelected(
                          e.target.checked
                            ? [...selected, t.id]
                            : selected.filter((x) => x !== t.id),
                        )
                      }
                    />
                  </td>
                )}
                <td>
                  <Button variant="link" onClick={() => setDetail(t.id)}>
                    {data?.units.find((u) => u.id === t.unitId)?.name}
                  </Button>
                </td>
                <td>{t.type}</td>
                <td>{t.assignee ?? "Unassigned"}</td>
                <td>{t.priority ? "Arrival today" : "Normal"}</td>
                <td>{t.started ? <RelativeTime at={t.started} /> : "—"}</td>
                <td className="num">
                  {t.started
                    ? `${Math.max(0, Math.floor(((t.completed ? new Date(t.completed).getTime() : now) - new Date(t.started).getTime()) / 60000))}m`
                    : "—"}
                </td>
                <td>
                  <OperationalPill status={t.status} />
                </td>
                {manages && (
                  <td>
                    <Button variant="ghost" onClick={() => setAssign([t.id])}>
                      Reassign
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </DataTable>
        )}
      </QueryState>
      <AssignDialog
        open={assign.length > 0}
        onClose={() => setAssign([])}
        bulk={assign.length > 1}
        onAssign={(name) => {
          if (!data) return;
          save(
            {
              ...data,
              tasks: data.tasks.map((t) =>
                assign.includes(t.id)
                  ? {
                      ...t,
                      assignee: name,
                      status: t.status === "Unassigned" ? "Assigned" : t.status,
                      assigned: new Date().toISOString(),
                      activity: [
                        ...t.activity,
                        { text: `Assigned to ${name}`, at: new Date().toISOString() },
                      ],
                    }
                  : t,
              ),
            },
            "Tasks assigned",
          );
          setSelected([]);
        }}
      />
      <Sheet open={Boolean(detail)} onOpenChange={(o) => !o && setDetail("")}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-[860px]">
          <SheetHeader>
            <SheetTitle>Cleaning task</SheetTitle>
            <SheetDescription>{detail}</SheetDescription>
          </SheetHeader>
          {detail && (
            <div className="mt-5">
              <TaskDetailPage id={detail} embedded />
            </div>
          )}
        </SheetContent>
      </Sheet>
      <Sheet open={create} onOpenChange={setCreate}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-[440px]">
          <SheetHeader>
            <SheetTitle>New task</SheetTitle>
            <SheetDescription>Create a cleaning task for a unit.</SheetDescription>
          </SheetHeader>
          <form
            className="mt-6 space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!data || !newUnit) return;
              const at = new Date().toISOString();
              save(
                {
                  ...data,
                  tasks: [
                    ...data.tasks,
                    {
                      id: crypto.randomUUID(),
                      unitId: newUnit,
                      type: newType,
                      status: newAssignee
                        ? newStatus === "Unassigned"
                          ? "Assigned"
                          : newStatus
                        : "Unassigned",
                      assignee: newAssignee || undefined,
                      priority,
                      created: at,
                      checks: Array(6).fill(false),
                      itemNotes: Array(6).fill(""),
                      itemPhotos: Array.from({ length: 6 }, () => []),
                      notes: [],
                      photos: [],
                      activity: [{ text: "Task created", at }],
                    },
                  ],
                },
                "Task created",
              );
              setCreate(false);
            }}
          >
            <Field label="Unit">
              <select
                aria-label="Task unit"
                required
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                className="h-11 rounded-md border bg-card px-3"
              >
                <option value="">Select unit</option>
                {data?.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Clean type">
              <select
                className="h-11 rounded-md border bg-card px-3"
                value={newType}
                onChange={(e) => setNewType(e.target.value as CleaningTask["type"])}
              >
                {["Checkout", "Stayover", "Deep"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="Assignee">
              <select
                className="h-11 rounded-md border bg-card px-3"
                value={newAssignee}
                onChange={(e) => setNewAssignee(e.target.value)}
              >
                <option value="">Unassigned</option>
                {staffNames.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </Field>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={priority}
                onChange={(e) => setPriority(e.target.checked)}
              />
              Arrival today
            </label>
            <Button className="h-11 w-full" disabled={!newUnit}>
              Create task
            </Button>
          </form>
        </SheetContent>
      </Sheet>
    </>
  );
}
