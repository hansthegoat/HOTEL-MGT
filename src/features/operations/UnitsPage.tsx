import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Sparkles, SlidersHorizontal, Wrench } from "lucide-react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageTransition } from "@/components/motion/PageTransition";
import { getStaff } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { visibleUnits, type OperationalUnit, type UnitStatus } from "@/lib/operations";
import { useOperations, useSave } from "./use-operations";
import {
  Segments,
  QueryState,
  UnitStatusPill,
  DataTable,
  OpsMenu,
  ConfirmDialog,
  Saving,
} from "@/components/operations/Primitives";
export function UnitCard({
  unit,
  large = false,
  action,
}: {
  unit: OperationalUnit;
  large?: boolean;
  action?: () => void;
}) {
  const navigate = useNavigate();
  const label =
    unit.status === "Dirty"
      ? "Start clean"
      : unit.status === "Cleaning"
        ? "Complete clean"
        : unit.status === "Occupied"
          ? "Check out"
          : unit.status === "Out of Service" || unit.status === "Maintenance"
            ? "View issue"
            : "View";
  return (
    <article
      className={cn(
        "group relative min-h-[188px] rounded-xl border border-border bg-card p-4 transition-shadow hover:shadow-sm",
        large && "min-h-[224px] p-5",
      )}
    >
      <div className="flex justify-between gap-2">
        <Link
          to="/units/$id"
          params={{ id: unit.id }}
          className="min-w-0 flex-1 after:absolute after:inset-0 after:rounded-xl"
        >
          <h3 className={cn("text-[15px] font-medium", large && "text-lg")}>{unit.name}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{unit.type}</p>
        </Link>
        <span
          aria-label={unit.status}
          className={cn(
            "mt-1.5 size-2 shrink-0 rounded-full",
            unit.status === "Ready"
              ? "bg-success"
              : unit.status === "Occupied"
                ? "bg-info"
                : ["Dirty", "Cleaning"].includes(unit.status)
                  ? "bg-warning"
                  : "bg-danger",
          )}
        />
      </div>
      {large && (
        <div className="mt-3">
          <UnitStatusPill status={unit.status} />
        </div>
      )}
      <p className="mt-4 truncate text-[13px] text-muted-foreground">
        {unit.guest
          ? `${unit.guest} · until ${unit.until ? format(new Date(unit.until), "EEE d MMM") : ""}`
          : unit.nextArrival
            ? `Next arrival ${unit.nextArrival.toLowerCase()}`
            : unit.context}
      </p>
      <div className="relative z-10 mt-3 flex min-h-11 items-center justify-between">
        <Button
          variant="ghost"
          className="min-h-11 px-2 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"
          onClick={() =>
            action ? action() : navigate({ to: "/units/$id", params: { id: unit.id } })
          }
        >
          {label}
        </Button>
        <OpsMenu
          items={[
            {
              label: "View unit",
              action: () => navigate({ to: "/units/$id", params: { id: unit.id } }),
            },
            {
              label: "Report issue",
              action: () => navigate({ to: "/maintenance/new", search: { unit: unit.id } }),
            },
          ]}
        />
      </div>
    </article>
  );
}
export function UnitsPage() {
  const q = useOperations();
  const { save, saving } = useSave();
  const staff = getStaff();
  const navigate = useNavigate();
  const [view, setView] = useState("Board");
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sort, setSort] = useState("name");
  const [desc, setDesc] = useState(false);
  const [checkout, setCheckout] = useState<OperationalUnit>();
  const data = q.data;
  const all = data ? visibleUnits(data, staff.role, staff.name) : [];
  const filters = ["All", "Ready", "Occupied", "Dirty", "Cleaning", "Blocked"];
  const matches = (u: OperationalUnit, s: string) =>
    s === "All" ||
    (s === "Blocked" ? ["Maintenance", "Out of Service"].includes(u.status) : u.status === s);
  const list = all
    .filter(
      (u) =>
        matches(u, filter) && `${u.name} ${u.type}`.toLowerCase().includes(search.toLowerCase()),
    )
    .sort(
      (a, b) =>
        String(a[sort as "name" | "type" | "status"]).localeCompare(
          String(b[sort as "name" | "type" | "status"]),
        ) * (desc ? -1 : 1),
    );
  const action = (u: OperationalUnit) => {
    if (u.status === "Occupied") {
      setCheckout(u);
      return;
    }
    if (["Dirty", "Cleaning"].includes(u.status) && data) {
      const task = data.tasks.find(
        (t) => t.unitId === u.id && !["Ready", "Cancelled"].includes(t.status),
      );
      if (task) navigate({ to: "/housekeeping/tasks/$id", params: { id: task.id } });
      else navigate({ to: "/units/$id", params: { id: u.id } });
      return;
    }
    if (["Maintenance", "Out of Service"].includes(u.status) && data) {
      const issue = data.issues.find((i) => i.unitId === u.id && i.blocking);
      if (issue) {
        navigate({ to: "/maintenance/$id", params: { id: issue.id } });
        return;
      }
    }
    navigate({ to: "/units/$id", params: { id: u.id } });
  };
  const headerSort = (field: string, label: string) => (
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
    <PageTransition>
      <PageHeader
        title="Units"
        subtitle={
          <span className="tabular-nums">
            {all.length || 11} units · {all.filter((u) => u.status === "Ready").length} available
            tonight
          </span>
        }
        actions={
          <>
            <Saving saving={saving} />
            <Button variant="ghost" onClick={() => setFiltersOpen(!filtersOpen)}>
              <SlidersHorizontal />
              Filters
            </Button>
            <Button variant="secondary" asChild>
              <Link to="/maintenance/new" search={{ unit: undefined }}>
                <Wrench />
                Report issue
              </Link>
            </Button>
          </>
        }
      />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex max-w-full gap-1 overflow-x-auto">
          {filters.map((f) => (
            <Button
              key={f}
              variant={filter === f ? "secondary" : "ghost"}
              className="min-h-11 px-3"
              onClick={() => setFilter(f)}
            >
              {f}
              <span className="num text-xs text-muted-foreground">
                {all.filter((u) => matches(u, f)).length}
              </span>
            </Button>
          ))}
        </div>
        <Segments values={["Board", "Grid", "Table"]} value={view} onChange={setView} />
      </div>
      {filtersOpen && (
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <input
            aria-label="Search units"
            placeholder="Search unit or type"
            className="h-11 rounded-md border border-border bg-card px-3"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Button variant="ghost" asChild>
            <Link to="/unit-types">Unit types</Link>
          </Button>
        </div>
      )}
      <QueryState loading={q.isPending} error={q.isError} retry={() => q.refetch()} view={view}>
        {list.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title="No units match these filters"
            action={
              <Button
                variant="ghost"
                onClick={() => {
                  setFilter("All");
                  setSearch("");
                }}
              >
                Clear filters
              </Button>
            }
          />
        ) : view === "Board" ? (
          <div className="flex gap-4 overflow-x-auto pb-4">
            {["Ready", "Occupied", "Dirty", "Maintenance"].map((col) => {
              const cards = list.filter((u) =>
                col === "Dirty"
                  ? ["Dirty", "Cleaning", "Cleaned"].includes(u.status)
                  : col === "Maintenance"
                    ? ["Maintenance", "Out of Service", "House Use", "Day Use"].includes(u.status)
                    : u.status === col,
              );
              return (
                <section key={col} className="w-[260px] min-w-[240px] flex-1">
                  <div className="mb-4 flex h-8 items-center gap-2">
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        col === "Ready"
                          ? "bg-success"
                          : col === "Occupied"
                            ? "bg-info"
                            : col === "Dirty"
                              ? "bg-warning"
                              : "bg-danger",
                      )}
                    />
                    <h2 className="text-[13px] font-medium">{col}</h2>
                    <span className="num text-xs text-muted-foreground">{cards.length}</span>
                  </div>
                  <div className="space-y-3">
                    {cards.map((u) => (
                      <UnitCard key={u.id} unit={u} action={() => action(u)} />
                    ))}
                    {!cards.length && (
                      <p className="py-12 text-center text-xs text-muted-foreground">
                        {col === "Maintenance" ? "No active issues" : "—"}
                      </p>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        ) : view === "Grid" ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {list.map((u) => (
              <UnitCard key={u.id} unit={u} large action={() => action(u)} />
            ))}
          </div>
        ) : (
          <DataTable
            headers={[
              headerSort("name", "Unit"),
              headerSort("type", "Type"),
              headerSort("status", "Status"),
              "Current guest",
              "Next arrival",
              "Housekeeping",
              "Maintenance",
              "",
            ]}
          >
            {list.map((u) => (
              <tr key={u.id}>
                <td>
                  <Link to="/units/$id" params={{ id: u.id }} className="font-medium text-accent">
                    {u.name}
                  </Link>
                </td>
                <td>{u.type}</td>
                <td>
                  <UnitStatusPill status={u.status} />
                </td>
                <td>{u.guest ?? "—"}</td>
                <td className="num">{u.nextArrival ?? "—"}</td>
                <td>
                  {data?.tasks.find(
                    (t) => t.unitId === u.id && !["Ready", "Cancelled"].includes(t.status),
                  )?.status ?? "Ready"}
                </td>
                <td>
                  {data?.issues.filter(
                    (i) => i.unitId === u.id && !["Resolved", "Cancelled"].includes(i.status),
                  ).length ?? 0}
                </td>
                <td>
                  <OpsMenu items={[{ label: "View", action: () => action(u) }]} />
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </QueryState>
      <ConfirmDialog
        open={Boolean(checkout)}
        onClose={() => setCheckout(undefined)}
        title="Check out guest?"
        description="The unit will be marked dirty and a checkout cleaning task will be created."
        onConfirm={() => {
          if (!checkout || !data) return;
          const at = new Date().toISOString();
          save(
            {
              ...data,
              units: data.units.map((u) =>
                u.id === checkout.id
                  ? {
                      ...u,
                      status: "Dirty",
                      guest: undefined,
                      phone: undefined,
                      until: undefined,
                      context: "Checkout clean",
                    }
                  : u,
              ),
              tasks: [
                ...data.tasks,
                {
                  id: crypto.randomUUID(),
                  unitId: checkout.id,
                  type: "Checkout",
                  status: "Unassigned",
                  priority: false,
                  created: at,
                  checks: Array(6).fill(false),
                  itemNotes: Array(6).fill(""),
                  itemPhotos: Array.from({ length: 6 }, () => []),
                  notes: [],
                  photos: [],
                  activity: [{ text: "Created at checkout", at }],
                },
              ],
            },
            `${checkout.name} checked out`,
          );
        }}
      />
    </PageTransition>
  );
}
