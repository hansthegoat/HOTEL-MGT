import { useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import { CheckCircle, Clock, BellRing, DoorClosed, Hourglass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { RoomOpening } from "@/components/shared/RoomOpening";
import { SeenMark, useHeldChanges } from "@/components/shared/Changed";
import { getStaff } from "@/lib/auth";
import { applyTask, type CleaningTask, type OperationalUnit } from "@/lib/operations";
import { cn } from "@/lib/utils";
import { useOperations, useSave } from "./use-operations";
import { WaitingBadge, WaitingList } from "@/components/operations/Waiting";
import { useQueue } from "@/lib/offline/use-queue";
import { waitingTaskIds } from "@/lib/offline/queue-logic";
import { Saving } from "@/components/operations/Primitives";
import { BIG_BUTTON, KIND, Reveal, RoomCardsSkeleton, openingFor } from "./phone-parts";

type Row = { task: CleaningTask; unit: OperationalUnit | undefined };

/** Do-this-first order: a guest arriving soon, then checkouts, then stayovers, then rooms waiting for a check. */
const rank = ({ task }: Row) =>
  task.status === "Cleaned" ? 3 : task.priority ? 0 : task.type === "Checkout" ? 1 : 2;

function note(row: Row): { text: string; icon: typeof Clock; tone: "gold" | "plain" } {
  const { task, unit } = row;
  if (task.status === "Cleaned")
    return { text: "Cleaned. Waiting for a check.", icon: Hourglass, tone: "plain" };
  if (task.priority)
    return {
      text: unit?.nextArrival
        ? `A guest arrives ${unit.nextArrival.toLowerCase()}`
        : "A guest arrives soon",
      icon: BellRing,
      tone: "gold",
    };
  if (task.dnd)
    return { text: "Do not disturb sign is on. Knock first.", icon: DoorClosed, tone: "plain" };
  return { text: KIND[task.type].line, icon: Clock, tone: "plain" };
}

export function MyTasksPage() {
  const q = useOperations();
  const data = q.data;
  const staff = getStaff();
  const name = staff.role === "Manager" ? "Abena Frimpong" : staff.name;
  const { save, saving } = useSave();
  const waiting = waitingTaskIds(useQueue());
  const navigate = useNavigate();

  const rows = useMemo<Row[]>(() => {
    const mine = (data?.tasks ?? []).filter(
      (t) => t.assignee === name && !["Ready", "Cancelled"].includes(t.status),
    );
    return mine
      .map((task) => ({ task, unit: data?.units.find((u) => u.id === task.unitId) }))
      .sort((a, b) => rank(a) - rank(b));
  }, [data, name]);

  // A room whose details move after the list has loaded (a guest now arriving earlier) stays gold until Seen.
  const held = useHeldChanges(
    "housekeeping-my-rooms",
    q.data ? rows : undefined,
    (r) => r.task.id,
    (r) => `${r.task.priority}|${r.task.type}|${r.unit?.nextArrival ?? ""}|${r.task.dnd ?? false}`,
  );

  const open = (id: string) => navigate({ to: "/housekeeping/tasks/$id", params: { id } });

  const go = (row: Row) => {
    const { task } = row;
    if (data && (task.status === "Assigned" || task.status === "Unassigned")) {
      save(
        applyTask(data, {
          ...task,
          status: "In Progress",
          started: new Date().toISOString(),
          activity: [...task.activity, { text: "Cleaning started", at: new Date().toISOString() }],
        }),
        "Cleaning started",
      );
    }
    open(task.id);
  };

  const first = name.split(" ")[0];

  return (
    <div className="mx-auto max-w-[640px] md:max-w-3xl">
      <WaitingList className="mb-4" />
      <header className="mb-5">
        <h1 className="font-display text-[28px] leading-tight font-extrabold">My rooms</h1>
        <p className="mt-1 text-[15px] text-muted-foreground">
          {!q.isPending && rows.length
            ? `${rows.length} ${rows.length === 1 ? "room" : "rooms"} for you, ${first}. Do the top one first.`
            : `Hello, ${first}`}
        </p>
        <Saving saving={saving} />
      </header>

      {q.isError ? (
        <ErrorAlert
          message="Your rooms could not be loaded. Check the signal and try again."
          onRetry={() => q.refetch()}
        />
      ) : q.isPending ? (
        <RoomCardsSkeleton />
      ) : rows.length === 0 ? (
        <Reveal className="flex min-h-[50dvh] flex-col items-center justify-center rounded-2xl bg-card p-8 text-center shadow-sm ring-1 ring-border">
          <span className="flex size-20 items-center justify-center rounded-full bg-[#e3f4ec] text-[var(--verd)]">
            <CheckCircle className="size-10" strokeWidth={1.8} aria-hidden />
          </span>
          <h2 className="mt-5 font-display text-[24px] font-extrabold">
            No rooms for you right now
          </h2>
          <p className="mt-2 max-w-[28ch] text-[15px] text-muted-foreground">
            When a room needs cleaning, it will show up here.
          </p>
        </Reveal>
      ) : (
        <Reveal>
          <ol className="space-y-3 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
            {rows.map((row, i) => {
              const { task, unit } = row;
              const n = note(row);
              const Icon = n.icon;
              const done = task.checks.filter(Boolean).length;
              const changed = held.isChanged(task.id);
              const started = task.status === "In Progress";
              const waitingCheck = task.status === "Cleaned";
              const inspection = Boolean(data?.inspectionRequired);
              return (
                <li
                  key={task.id}
                  className={cn(
                    "change-fade rounded-2xl bg-card p-4 shadow-sm ring-1 ring-border",
                    changed && "changed",
                  )}
                >
                  <div className="flex items-center gap-3.5">
                    <span
                      aria-label={`Number ${i + 1}`}
                      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#131a2c] font-display text-[17px] font-extrabold text-white tabular-nums"
                    >
                      {i + 1}
                    </span>
                    <RoomOpening state={openingFor(task, unit?.status)} size={52} />
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-[28px] leading-none font-extrabold">
                        {unit?.name ?? task.unitId}
                      </p>
                      <p className="mt-1.5 text-[15px] font-semibold">{KIND[task.type].title}</p>
                    </div>
                  </div>
                  <p
                    className={cn(
                      "mt-3 flex items-center gap-2 text-[14.5px]",
                      n.tone === "gold"
                        ? "font-semibold text-[var(--ochre-ink)]"
                        : "text-muted-foreground",
                    )}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden />
                    {n.text}
                  </p>
                  {waiting.has(task.id) && <WaitingBadge className="mt-3" />}
                  {changed && <SeenMark className="mt-3" onSeen={() => held.seen(task.id)} />}
                  <Button
                    variant={waitingCheck ? "outline" : "default"}
                    className={cn(BIG_BUTTON, "mt-4")}
                    disabled={waitingCheck && inspection}
                    onClick={() => (waitingCheck ? open(task.id) : go(row))}
                  >
                    {waitingCheck
                      ? inspection
                        ? "Waiting for a check"
                        : "Mark room ready"
                      : started
                        ? `Carry on · ${done} of ${task.checks.length} done`
                        : "Start cleaning"}
                  </Button>
                </li>
              );
            })}
          </ol>
        </Reveal>
      )}
    </div>
  );
}
