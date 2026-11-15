import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useReducedMotion } from "motion/react";
import { Wrench, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { Avatar } from "@/components/layout/UserMenu";
import { getStaff } from "@/lib/auth";
import { issueStatuses, type MaintenanceIssue } from "@/lib/operations";
import { useOperations, useSave } from "./use-operations";
import {
  QueryState,
  Segments,
  DataTable,
  PriorityPill,
  OperationalPill,
  RelativeTime,
  OpsMenu,
  AssignDialog,
  Saving,
} from "@/components/operations/Primitives";
import { OperationalBoard } from "@/components/operations/OperationalBoard";
export function MaintenancePage() {
  const q = useOperations();
  const data = q.data;
  const staff = getStaff();
  const navigate = useNavigate();
  const { save, saving } = useSave();
  const reduced = useReducedMotion();
  const [view, setView] = useState("Table");
  const [filter, setFilter] = useState("All");
  const [blocking, setBlocking] = useState(false);
  const [mine, setMine] = useState(false);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("unitId");
  const [desc, setDesc] = useState(false);
  const [assign, setAssign] = useState("");
  const issues = (data?.issues ?? [])
    .filter(
      (i) =>
        i.status !== "Cancelled" &&
        (filter === "All" || i.status === filter) &&
        (!blocking || i.blocking) &&
        (!mine || i.assignee === staff.name) &&
        `${i.category} ${data?.units.find((u) => u.id === i.unitId)?.name}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort(
      (a, b) =>
        String(a[sort as "unitId" | "category" | "status" | "priority"]).localeCompare(
          String(b[sort as "unitId" | "category" | "status" | "priority"]),
        ) * (desc ? -1 : 1),
    );
  const update = (id: string, patch: Partial<MaintenanceIssue>, message: string) => {
    const issue = data?.issues.find((i) => i.id === id);
    if (!data || !issue) return;
    if (patch.status === "Assigned" && !issue.assignee) {
      setAssign(id);
      return;
    }
    save(
      {
        ...data,
        issues: data.issues.map((i) =>
          i.id === id
            ? {
                ...i,
                ...patch,
                activity: [...i.activity, { text: message, at: new Date().toISOString() }],
              }
            : i,
        ),
      },
      message,
    );
  };
  const head = (field: string, label: string) => (
    <Button
      variant="ghost"
      className="px-0"
      onClick={() => {
        setSort(field);
        setDesc(sort === field ? !desc : false);
      }}
    >
      {label}
      {sort === field ? (desc ? " ↓" : " ↑") : ""}
    </Button>
  );
  return (
    <>
      <PageHeader
        title="Maintenance"
        subtitle={
          <span className="tabular-nums">
            {data?.issues.filter((i) => !["Resolved", "Cancelled"].includes(i.status)).length ?? 0}{" "}
            open · {data?.issues.filter((i) => i.blocking).length ?? 0} blocking inventory
          </span>
        }
        actions={
          <>
            <Saving saving={saving} />
            <Button asChild>
              <Link to="/maintenance/new" search={{ unit: undefined }}>
                <Plus />
                Report issue
              </Link>
            </Button>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex max-w-full overflow-x-auto">
          {["All", ...issueStatuses].map((s) => (
            <Button
              key={s}
              variant={s === filter ? "secondary" : "ghost"}
              className="min-h-11 px-3"
              onClick={() => setFilter(s)}
            >
              {s}
              <span className="num text-xs text-muted-foreground">
                {data?.issues.filter(
                  (i) => i.status !== "Cancelled" && (s === "All" || i.status === s),
                ).length ?? 0}
              </span>
            </Button>
          ))}
        </div>
        <Segments values={["Board", "Table"]} value={view} onChange={setView} />
      </div>
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            checked={blocking}
            onChange={(e) => setBlocking(e.target.checked)}
          />
          Blocking
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
          My work
        </label>
        <input
          aria-label="Search issues"
          placeholder="Search issues"
          className="h-11 rounded-md border border-border bg-card px-3"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <QueryState loading={q.isPending} error={q.isError} retry={() => q.refetch()} view={view}>
        {!issues.length ? (
          <EmptyState
            icon={Wrench}
            title="No active issues"
            action={
              <Button
                variant="ghost"
                onClick={() => {
                  setFilter("All");
                  setBlocking(false);
                  setMine(false);
                  setSearch("");
                }}
              >
                Clear filters
              </Button>
            }
          />
        ) : view === "Table" ? (
          <DataTable
            headers={[
              head("unitId", "Unit"),
              head("category", "Category"),
              head("priority", "Priority"),
              head("status", "Status"),
              "Assignee",
              "Blocks sale",
              "Reported",
              "",
            ]}
          >
            {issues.map((i) => (
              <tr key={i.id}>
                <td>
                  <Link to="/units/$id" params={{ id: i.unitId }} className="text-accent">
                    {data?.units.find((u) => u.id === i.unitId)?.name}
                  </Link>
                </td>
                <td>
                  <Link to="/maintenance/$id" params={{ id: i.id }} className="font-medium">
                    {i.category}
                  </Link>
                </td>
                <td>
                  <PriorityPill priority={i.priority} />
                </td>
                <td>
                  <OperationalPill status={i.status} />
                </td>
                <td>{i.assignee ?? "Unassigned"}</td>
                <td>
                  <span
                    aria-label={i.blocking ? "Blocks sale" : "Does not block sale"}
                    className={
                      i.blocking
                        ? "inline-block size-2 rounded-full bg-danger"
                        : "inline-block size-2 rounded-full bg-border"
                    }
                  />
                </td>
                <td>
                  <RelativeTime at={i.created} />
                </td>
                <td>
                  <OpsMenu
                    items={[
                      {
                        label: "View issue",
                        action: () => navigate({ to: "/maintenance/$id", params: { id: i.id } }),
                      },
                      { label: "Reassign", action: () => setAssign(i.id) },
                    ]}
                  />
                </td>
              </tr>
            ))}
          </DataTable>
        ) : (
          <OperationalBoard
            statuses={issueStatuses}
            items={issues}
            onMove={(id, status) => {
              if (status === "Resolved") {
                navigate({ to: "/maintenance/$id", params: { id } });
                return;
              }
              update(
                id,
                { status: status as MaintenanceIssue["status"] },
                `Issue moved to ${status}`,
              );
            }}
            render={(i) => (
              <article className="rounded-lg border border-border bg-card p-3 transition-shadow hover:shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <Link to="/maintenance/$id" params={{ id: i.id }} className="text-sm font-medium">
                    {data?.units.find((u) => u.id === i.unitId)?.name}
                  </Link>
                  <PriorityPill priority={i.priority} />
                </div>
                <p className="mt-2 truncate text-[13px] text-muted-foreground">{i.category}</p>
                <div className="mt-4 flex items-center gap-2">
                  {i.assignee ? (
                    <Avatar name={i.assignee} className="size-6" />
                  ) : (
                    <span className="text-xs text-muted-foreground">Unassigned</span>
                  )}
                  <RelativeTime at={i.created} />
                </div>
                {reduced && (
                  <select
                    aria-label={`Change status ${i.id}`}
                    className="mt-3 h-11 w-full rounded-md border bg-card px-2"
                    value={i.status}
                    onChange={(e) => {
                      if (e.target.value === "Resolved")
                        navigate({ to: "/maintenance/$id", params: { id: i.id } });
                      else
                        update(
                          i.id,
                          { status: e.target.value as MaintenanceIssue["status"] },
                          `Issue moved to ${e.target.value}`,
                        );
                    }}
                  >
                    {issueStatuses.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                )}
              </article>
            )}
          />
        )}
      </QueryState>
      <AssignDialog
        open={Boolean(assign)}
        onClose={() => setAssign("")}
        onAssign={(assignee) =>
          update(assign, { assignee, status: "Assigned" }, "Issue reassigned")
        }
      />
    </>
  );
}
