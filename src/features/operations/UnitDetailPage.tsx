import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { BedDouble } from "lucide-react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusPill } from "@/components/shared/StatusPill";
import { formatDate } from "@/lib/utils";
import { getReservations } from "@/lib/api/reservations";
import { useQuery } from "@tanstack/react-query";
import { getStaff } from "@/lib/auth";
import { isManager, visibleUnits, type UnitStatus } from "@/lib/operations";
import { useOperations, useSave } from "./use-operations";
import { useRooms } from "@/features/rooms/use-rooms";
import { RoomAbout } from "@/features/rooms/RoomAbout";
import { canEditRooms } from "@/features/rooms/room-form";
import {
  UnitStatusPill,
  Section,
  QueryState,
  OpsMenu,
  ConfirmDialog,
  DataTable,
  NoItems,
  Progress,
  Saving,
} from "@/components/operations/Primitives";
export function UnitDetailPage({ id }: { id: string }) {
  const q = useOperations();
  const rooms = useRooms();
  const room = rooms.data?.find((r) => r.id === id);
  const data = q.data;
  const staff = getStaff();
  const navigate = useNavigate();
  const { save, saving } = useSave();
  const [confirm, setConfirm] = useState("");
  const [keysOpen, setKeysOpen] = useState(false);
  const [keyCount, setKeyCount] = useState(1);
  const [keyGuest, setKeyGuest] = useState("");
  const [history, setHistory] = useState(false);
  const rq = useQuery({
    queryKey: ["reservations"],
    queryFn: getReservations,
    enabled: isManager(staff.role),
  });
  const unit = data
    ? visibleUnits(data, staff.role, staff.name).find((u) => u.id === id)
    : undefined;
  const tasks =
    data?.tasks
      .filter((t) => t.unitId === id && (isManager(staff.role) || t.assignee === staff.name))
      .slice(-5)
      .reverse() ?? [];
  const issues =
    data?.issues
      .filter((i) => i.unitId === id)
      .slice(-5)
      .reverse() ?? [];
  const activeTask = tasks.find((t) => !["Ready", "Cancelled"].includes(t.status));
  const activeIssue = issues.find(
    (i) => i.blocking && !["Resolved", "Cancelled"].includes(i.status),
  );
  const mark = (status: UnitStatus, reason = "") => {
    if (!data || !unit) return;
    save(
      {
        ...data,
        units: data.units.map((u) =>
          u.id === id
            ? {
                ...u,
                status,
                context: reason || "Available for sale tonight",
                blockReason: reason || undefined,
                blockedAt: status === "Out of Service" ? new Date().toISOString() : undefined,
              }
            : u,
        ),
      },
      `${unit.name} marked ${status}`,
      status !== "Out of Service",
    );
  };
  const report = () => navigate({ to: "/maintenance/new", search: { unit: id } });
  const taskAction = () => {
    if (activeTask) {
      navigate({ to: "/housekeeping/tasks/$id", params: { id: activeTask.id } });
      return;
    }
    if (!unit || !data) return;
    const at = new Date().toISOString();
    const task = {
      id: crypto.randomUUID(),
      unitId: id,
      type: "Checkout" as const,
      status: "In Progress" as const,
      assignee: staff.name,
      priority: false,
      created: at,
      started: at,
      checks: Array(6).fill(false),
      itemNotes: Array(6).fill(""),
      itemPhotos: Array.from({ length: 6 }, () => []),
      notes: [],
      photos: [],
      activity: [{ text: `Started by ${staff.name}`, at }],
    };
    save(
      {
        ...data,
        units: data.units.map((u) =>
          u.id === id ? { ...u, status: "Cleaning", context: `Started by ${staff.firstName}` } : u,
        ),
        tasks: [...data.tasks, task],
      },
      "Cleaning started",
    );
    navigate({ to: "/housekeeping/tasks/$id", params: { id: task.id } });
  };
  const primary = () => {
    if (!unit) return;
    if (unit.status === "Ready") {
      mark("Dirty", "Checkout clean");
      return;
    }
    if (unit.status === "Occupied") {
      setConfirm("checkout");
      return;
    }
    if (["Dirty", "Cleaning", "Cleaned"].includes(unit.status)) {
      taskAction();
      return;
    }
    if (unit.status === "Out of Service") {
      setConfirm("return");
      return;
    }
    if (activeIssue) navigate({ to: "/maintenance/$id", params: { id: activeIssue.id } });
  };
  const label =
    unit?.status === "Ready"
      ? "Mark dirty"
      : unit?.status === "Occupied"
        ? "Check out"
        : unit?.status === "Dirty"
          ? "Start clean"
          : unit?.status === "Cleaning"
            ? "Complete clean"
            : unit?.status === "Cleaned"
              ? "Mark ready"
              : unit?.status === "Out of Service"
                ? "Return to service"
                : "View issue";
  return (
    <>
      <QueryState loading={q.isPending} error={q.isError} retry={() => q.refetch()}>
        {!unit ? (
          <EmptyState
            icon={BedDouble}
            title="Unit not found"
            action={
              <Button asChild variant="ghost">
                <Link to="/units">Back to units</Link>
              </Button>
            }
          />
        ) : (
          <>
            <PageHeader
              title={unit.name}
              subtitle={
                <span className="flex flex-wrap items-center gap-2">
                  {unit.type}
                  <UnitStatusPill status={unit.status} />
                </span>
              }
              actions={
                <>
                  <Saving saving={saving} />
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span>
                        <Button
                          disabled={unit.status === "Out of Service" && !isManager(staff.role)}
                          onClick={primary}
                        >
                          {label}
                        </Button>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {unit.status === "Out of Service" ? "Requires manager approval" : label}
                    </TooltipContent>
                  </Tooltip>
                  <OpsMenu
                    items={[
                      {
                        label: "Mark out of service",
                        action: () => setConfirm("block"),
                        disabled: !isManager(staff.role),
                      },
                      {
                        label: "Mark as house use",
                        action: () => setConfirm("house"),
                        disabled: !isManager(staff.role),
                      },
                      { label: "Report issue", action: report },
                      {
                        label: "Edit room",
                        action: () => navigate({ to: "/units/$id/edit", params: { id } }),
                        disabled: !canEditRooms(staff.roles),
                      },
                      { label: "View history", action: () => setHistory(!history) },
                    ]}
                  />
                </>
              }
            />
            <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
              <div className="min-w-0">
                {room && <RoomAbout room={room} canEdit={canEditRooms(staff.roles)} />}
                <Section title="Current status">
                  <div className="mb-3">
                    <UnitStatusPill status={unit.status} />
                  </div>
                  <p className="text-[13px] text-muted-foreground">
                    {unit.guest
                      ? `${unit.guest} · check-out ${unit.until ? format(new Date(unit.until), "EEE d MMM") : ""}, 11:00`
                      : unit.status === "Out of Service"
                        ? `Blocked since ${unit.blockedAt ? formatDate(new Date(unit.blockedAt)) : ""} · ${unit.blockReason}`
                        : unit.context}
                  </p>
                  {activeTask && unit.status === "Cleaning" && (
                    <div className="mt-4">
                      <Progress checks={activeTask.checks} />
                    </div>
                  )}
                  <Button
                    className="mt-4 min-h-11"
                    variant="secondary"
                    onClick={primary}
                    disabled={unit.status === "Out of Service" && !isManager(staff.role)}
                  >
                    {label}
                  </Button>
                  {activeIssue && (
                    <Button variant="link" className="ml-4" asChild>
                      <Link to="/maintenance/$id" params={{ id: activeIssue.id }}>
                        Issue #{activeIssue.id.replace("M-", "")}
                      </Link>
                    </Button>
                  )}
                </Section>
                {unit.guest && (
                  <Section title="Current stay">
                    <p className="font-medium">{unit.guest}</p>
                    {(isManager(staff.role) || staff.role === "Housekeeping") && (
                      <p className="num mt-1 text-[13px] text-muted-foreground">{unit.phone}</p>
                    )}
                    <p className="num mt-3 text-[13px]">
                      Check-out {unit.until ? formatDate(new Date(unit.until)) : "—"} · 2 guests
                    </p>
                    {isManager(staff.role) && (
                      <Button variant="link" asChild className="mt-3">
                        <Link to="/reservations">View reservation</Link>
                      </Button>
                    )}
                  </Section>
                )}
                <Section title="Housekeeping history">
                  <DataTable
                    headers={["Date", "Type", "Assignee", "Duration", "Completed", "Status"]}
                  >
                    {tasks.map((t) => (
                      <tr key={t.id}>
                        <td>
                          <Link
                            to="/housekeeping/tasks/$id"
                            params={{ id: t.id }}
                            className="text-accent"
                          >
                            {format(new Date(t.created), "d MMM")}
                          </Link>
                        </td>
                        <td>{t.type}</td>
                        <td>{t.assignee ?? "Unassigned"}</td>
                        <td className="num">
                          {t.started && t.completed
                            ? `${Math.max(0, Math.round((new Date(t.completed).getTime() - new Date(t.started).getTime()) / 60000))}m`
                            : "—"}
                        </td>
                        <td className="num">
                          {t.completed ? format(new Date(t.completed), "d MMM HH:mm") : "—"}
                        </td>
                        <td>{t.status}</td>
                      </tr>
                    ))}
                  </DataTable>
                  {!tasks.length && <NoItems title="No cleaning history" />}
                </Section>
                {staff.role !== "Housekeeping" && (
                  <Section title="Maintenance history">
                    <DataTable headers={["Date", "Category", "Status", "Assignee", "Resolved"]}>
                      {issues.map((i) => (
                        <tr key={i.id}>
                          <td className="num">{format(new Date(i.created), "d MMM")}</td>
                          <td>
                            <Link
                              to="/maintenance/$id"
                              params={{ id: i.id }}
                              className="text-accent"
                            >
                              {i.category}
                            </Link>
                          </td>
                          <td>{i.status}</td>
                          <td>{i.assignee ?? "Unassigned"}</td>
                          <td className="num">
                            {i.resolved ? format(new Date(i.resolved), "d MMM") : "—"}
                          </td>
                        </tr>
                      ))}
                    </DataTable>
                    {!issues.length && <NoItems title="No maintenance history" />}
                  </Section>
                )}
                {isManager(staff.role) && (
                  <Section title="Key / access">
                    <p className="tabular-nums">
                      {unit.keys
                        ? `${unit.keys} keys issued · ${unit.keyGuest ?? unit.guest ?? "Staff"}`
                        : "No keys issued"}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setKeyGuest(unit.guest ?? "");
                          setKeysOpen(true);
                        }}
                      >
                        Issue key
                      </Button>
                      <Button
                        variant="ghost"
                        className="text-danger"
                        onClick={() => setConfirm("lost")}
                        disabled={!unit.keys}
                      >
                        Report lost key
                      </Button>
                    </div>
                    {unit.lostKey && (
                      <p className="num mt-3 text-xs text-muted-foreground">{unit.lostKey}</p>
                    )}
                  </Section>
                )}
                {history && (
                  <Section title="Operational history">
                    <p className="text-muted-foreground">
                      {[...tasks.map((t) => t.id), ...issues.map((i) => i.id)].join(" · ") ||
                        "No history yet"}
                    </p>
                  </Section>
                )}
              </div>
              <aside className="min-w-0">
                <Section
                  title="Unit information"
                  action={
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span>
                          <Button variant="ghost" disabled>
                            Edit details
                          </Button>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>Available in Settings</TooltipContent>
                    </Tooltip>
                  }
                >
                  <dl className="grid grid-cols-2 gap-3 text-[13px]">
                    <dt className="text-muted-foreground">Type</dt>
                    <dd>{unit.type}</dd>
                    <dt className="text-muted-foreground">Floor</dt>
                    <dd className="num">{unit.floor}</dd>
                    <dt className="text-muted-foreground">Capacity</dt>
                    <dd className="num">{unit.capacity}</dd>
                    <dt className="text-muted-foreground">Accessible</dt>
                    <dd>{unit.accessible ? "Yes" : "No"}</dd>
                  </dl>
                  <p className="mt-4 text-[13px] text-muted-foreground">
                    {unit.amenities.join(" · ")}
                  </p>
                </Section>
                {isManager(staff.role) && (
                  <Section title="Upcoming arrivals">
                    {rq.isPending ? (
                      <p className="text-muted-foreground">Loading arrivals…</p>
                    ) : rq.isError ? (
                      <Button variant="ghost" onClick={() => rq.refetch()}>
                        Retry arrivals
                      </Button>
                    ) : (
                      rq.data
                        ?.filter((r) => r.unitId === id && new Date(r.checkIn) > new Date())
                        .slice(0, 3)
                        .map((r) => (
                          <div key={r.id} className="mb-4">
                            <p>{r.guest}</p>
                            <p className="num my-1 text-xs text-muted-foreground">
                              {formatDate(new Date(r.checkIn))} – {formatDate(new Date(r.checkOut))}
                            </p>
                            <StatusPill status={r.status} />
                          </div>
                        ))
                    )}
                    {rq.data && !rq.data.some((r) => r.unitId === id && new Date(r.checkIn) > new Date()) && (
                      <NoItems title="No upcoming arrivals" />
                    )}
                  </Section>
                )}
                <Section title="Quick actions">
                  <div className="flex flex-col items-start gap-2">
                    <Button variant="ghost" onClick={report}>
                      Report issue
                    </Button>
                    {isManager(staff.role) && (
                      <>
                        <Button
                          variant="ghost"
                          className="text-danger"
                          onClick={() => setConfirm("block")}
                        >
                          Block for maintenance
                        </Button>
                        <Button variant="ghost" onClick={() => setConfirm("house")}>
                          Mark as house use
                        </Button>
                      </>
                    )}
                  </div>
                </Section>
              </aside>
            </div>
          </>
        )}
      </QueryState>
      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => setConfirm("")}
        title={
          confirm === "return"
            ? "Return this unit to sale?"
            : confirm === "lost"
              ? "Report lost key?"
              : confirm === "checkout"
                ? "Check out guest?"
                : confirm === "house"
                  ? "Mark as house use?"
                  : "Block this unit?"
        }
        unblock={confirm === "return"}
        role={staff.role}
        requireReason={["block", "house"].includes(confirm)}
        onConfirm={(reason) => {
          if (!data || !unit) return;
          if (confirm === "return") {
            save(
              {
                ...data,
                units: data.units.map((u) =>
                  u.id === id
                    ? {
                        ...u,
                        status: "Ready",
                        context: "Available for sale tonight",
                        blockedAt: undefined,
                        blockReason: undefined,
                      }
                    : u,
                ),
                issues: data.issues.map((i) =>
                  i.unitId === id && i.blocking
                    ? {
                        ...i,
                        blocking: false,
                        activity: [
                          ...i.activity,
                          { text: `Returned to sale: ${reason}`, at: new Date().toISOString() },
                        ],
                      }
                    : i,
                ),
              },
              `${unit.name} returned to service`,
              false,
            );
          } else if (confirm === "lost") {
            save(
              {
                ...data,
                units: data.units.map((u) =>
                  u.id === id
                    ? {
                        ...u,
                        keys: Math.max(0, u.keys - 1),
                        lostKey: `1 lost key on ${formatDate(new Date())}`,
                      }
                    : u,
                ),
              },
              "Lost key recorded",
              false,
            );
          } else if (confirm === "checkout") {
            const at = new Date().toISOString();
            save(
              {
                ...data,
                units: data.units.map((u) =>
                  u.id === id
                    ? {
                        ...u,
                        status: "Dirty",
                        guest: undefined,
                        phone: undefined,
                        until: undefined,
                        keys: 0,
                        context: "Checkout clean",
                      }
                    : u,
                ),
                tasks: [
                  ...data.tasks,
                  {
                    id: crypto.randomUUID(),
                    unitId: id,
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
              `${unit.name} checked out`,
            );
          } else mark(confirm === "house" ? "House Use" : "Out of Service", reason);
        }}
      />
      <Dialog open={keysOpen} onOpenChange={setKeysOpen}>
        <DialogContent className="max-w-[calc(100%-32px)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Issue key</DialogTitle>
            <DialogDescription>Select a guest and number of keys.</DialogDescription>
          </DialogHeader>
          <label className="space-y-2">
            Guest
            <select
              aria-label="Guest for key"
              value={keyGuest}
              onChange={(e) => setKeyGuest(e.target.value)}
              className="h-11 w-full rounded-md border border-border bg-card px-3"
            >
              <option value="">Select guest</option>
              {Array.from(
                new Set(
                  [
                    unit?.guest,
                    ...(rq.data ?? []).filter((r) => r.unitId === id).map((r) => r.guest),
                  ].filter(Boolean),
                ),
              ).map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label>
            Count
            <Input
              aria-label="Key count"
              type="number"
              min={1}
              max={5}
              className="num mt-2"
              value={keyCount}
              onChange={(e) => setKeyCount(Number(e.target.value))}
            />
          </label>
          <Button
            disabled={!keyGuest || keyCount < 1 || keyCount > 5}
            onClick={() => {
              if (!data || !unit) return;
              save(
                {
                  ...data,
                  units: data.units.map((u) =>
                    u.id === id ? { ...u, keys: u.keys + keyCount, keyGuest } : u,
                  ),
                },
                `${keyCount} keys issued`,
              );
              setKeysOpen(false);
            }}
          >
            Issue key
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
