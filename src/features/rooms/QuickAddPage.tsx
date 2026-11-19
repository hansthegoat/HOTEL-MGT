import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, Check, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shared/PageHeader";
import { PageTransition } from "@/components/motion/PageTransition";
import { Skeleton } from "@/components/shared/Skeleton";
import { useShake } from "@/components/motion/useShake";
import { getStaff } from "@/lib/auth";
import { createRoom, roomsNotSwitchedOn, type Room } from "@/lib/api/units";
import { cn } from "@/lib/utils";
import { OwnerOnlyNotice } from "./RoomFormPage";
import { useLeaveGuard } from "./LeaveGuard";
import { roomMessage, useRefreshRooms, useRooms } from "./use-rooms";
import {
  SUGGESTED_TYPES, canEditRooms, hasErrors, isBlankRow, quickRowInput, validateQuickRows,
  type QuickRow, type QuickRowErrors,
} from "./room-form";

type RowState = { status: "idle" } | { status: "saving" } | { status: "done" } | { status: "failed"; message: string };

let counter = 0;
const newRow = (type = ""): QuickRow => ({ key: `r${++counter}`, name: "", type, rate: "" });

export interface QuickAddViewProps {
  existing: Pick<Room, "id" | "name" | "type">[];
  /** Saves one room. Throws on failure. */
  saveOne: (row: QuickRow) => Promise<void>;
  onSaved?: (() => void) | undefined;
  onDirtyChange?: ((dirty: boolean) => void) | undefined;
  initialRows?: QuickRow[] | undefined;
}

/** Many rooms in one screen: name, type, rate. Saved one by one, with progress, so one problem stops nothing else. */
export function QuickAddView({ existing, saveOne, onSaved, onDirtyChange, initialRows }: QuickAddViewProps) {
  const types = useMemo(() => {
    const used = [...new Set(existing.map((r) => r.type).filter(Boolean))];
    return [...used, ...SUGGESTED_TYPES.filter((t) => !used.some((u) => u.toLowerCase() === t.toLowerCase()))];
  }, [existing]);
  const [rows, setRows] = useState<QuickRow[]>(() => initialRows ?? Array.from({ length: 5 }, () => newRow(types[0] ?? "")));
  const [states, setStates] = useState<Record<string, RowState>>({});
  const [errors, setErrors] = useState<Record<string, QuickRowErrors>>({});
  const [running, setRunning] = useState(false);
  const [stopped, setStopped] = useState<string>();
  const [formRef, shake] = useShake<HTMLDivElement>();

  const doneCount = rows.filter((r) => states[r.key]?.status === "done").length;
  const todo = rows.filter((r) => !isBlankRow(r) && states[r.key]?.status !== "done");
  const typed = rows.filter((r) => !isBlankRow(r)).length;
  const dirty = rows.some((r) => !isBlankRow(r) && states[r.key]?.status !== "done");
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const edit = (key: string, patch: Partial<QuickRow>) => {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setErrors((e) => (e[key] ? { ...e, [key]: {} } : e));
    setStates((s) => (s[key]?.status === "failed" ? { ...s, [key]: { status: "idle" } } : s));
  };

  const saveAll = async () => {
    setStopped(undefined);
    // Rooms already saved count as existing, so a typed-twice name is caught even across retries.
    const saved = rows.filter((r) => states[r.key]?.status === "done").map((r) => ({ id: r.key, name: r.name }));
    const e = validateQuickRows(todo, [...existing, ...saved]);
    setErrors(e);
    if (hasErrors(e)) {
      shake();
      return;
    }
    setRunning(true);
    for (const r of todo) {
      setStates((s) => ({ ...s, [r.key]: { status: "saving" } }));
      try {
        await saveOne(r);
        setStates((s) => ({ ...s, [r.key]: { status: "done" } }));
      } catch (err) {
        const message = roomMessage(err);
        setStates((s) => ({ ...s, [r.key]: { status: "failed", message } }));
        if (roomsNotSwitchedOn(err)) {
          // Every other room would fail the same way: stop here.
          setStopped(message);
          break;
        }
      }
    }
    setRunning(false);
    onSaved?.();
  };

  const failed = rows.filter((r) => states[r.key]?.status === "failed").length;
  const allDone = typed > 0 && todo.length === 0;
  const progressPct = typed ? Math.round((doneCount / typed) * 100) : 0;

  return (
    <div ref={formRef} className="grid max-w-4xl gap-5 pb-4">
      {stopped && (
        <p role="alert" className="flex items-start gap-2.5 rounded-xl bg-[#fbe6e6] px-4 py-3 text-[14px] font-semibold text-[var(--danger)]">
          <AlertTriangle className="mt-0.5 size-4.5 shrink-0" aria-hidden />
          {stopped}
        </p>
      )}
      <section className="rounded-2xl bg-card p-5 shadow-sm ring-1 ring-border sm:p-6">
        <p className="text-[15px] text-muted-foreground">
          Type each room&apos;s name, kind and nightly rate. Add the beds, description and amenities later by opening the room.
        </p>
        <div aria-hidden className="mt-4 hidden grid-cols-[1.2fr_1.2fr_1fr_auto] gap-2.5 text-[13px] font-bold text-muted-foreground sm:grid">
          <span>Room name</span>
          <span>Kind of room</span>
          <span>Nightly rate</span>
          <span className="w-28" />
        </div>
        <ul className="mt-1.5 grid gap-3">
          {rows.map((r, i) => {
            const st = states[r.key] ?? { status: "idle" as const };
            const er = errors[r.key] ?? {};
            const locked = st.status === "done" || st.status === "saving";
            return (
              <li
                key={r.key}
                className={cn(
                  "grid gap-2.5 rounded-xl border p-3 sm:grid-cols-[1.2fr_1.2fr_1fr_auto] sm:items-start sm:border-0 sm:p-0",
                  st.status === "done" ? "border-[var(--verd)]/40 bg-[#e3f4ec]/50" : "border-border",
                )}
              >
                <label className="grid gap-1">
                  <span className="text-[13px] font-bold sm:sr-only">Room name</span>
                  <Input
                    className="h-12 text-[16px] md:text-[16px]"
                    value={r.name}
                    placeholder={`Room ${101 + i}`}
                    disabled={locked}
                    aria-label={`Room ${i + 1} name`}
                    aria-invalid={Boolean(er.name)}
                    onChange={(e) => edit(r.key, { name: e.target.value })}
                  />
                  {er.name && <small role="alert" className="text-[13px] font-semibold text-danger">{er.name}</small>}
                </label>
                <label className="grid gap-1">
                  <span className="text-[13px] font-bold sm:sr-only">Kind of room</span>
                  <Input
                    className="h-12 text-[16px] md:text-[16px]"
                    value={r.type}
                    list="quick-types"
                    placeholder="Kind of room"
                    disabled={locked}
                    aria-label={`Room ${i + 1} kind`}
                    aria-invalid={Boolean(er.type)}
                    onChange={(e) => edit(r.key, { type: e.target.value })}
                  />
                  {er.type && <small role="alert" className="text-[13px] font-semibold text-danger">{er.type}</small>}
                </label>
                <label className="grid gap-1">
                  <span className="text-[13px] font-bold sm:sr-only">Nightly rate (GH₵)</span>
                  <span className="relative block">
                    <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[14px] font-bold text-muted-foreground" aria-hidden>GH₵</span>
                    <Input
                      inputMode="decimal"
                      className="num h-12 pl-12 text-[16px] font-semibold md:text-[16px]"
                      value={r.rate}
                      placeholder="e.g. 450"
                      disabled={locked}
                      aria-label={`Room ${i + 1} nightly rate in cedis`}
                      aria-invalid={Boolean(er.rate)}
                      onChange={(e) => edit(r.key, { rate: e.target.value })}
                    />
                  </span>
                  {er.rate && <small role="alert" className="text-[13px] font-semibold text-danger">{er.rate}</small>}
                </label>
                <div className={cn("min-h-12 items-center gap-1.5 text-[14px] font-semibold sm:w-28", st.status === "idle" ? "hidden sm:flex" : "flex")} aria-live="polite">
                  {st.status === "saving" && (
                    <>Saving…</>
                  )}
                  {st.status === "done" && (
                    <span className="flex items-center gap-1.5 text-[var(--verd)]">
                      <Check className="size-4" strokeWidth={2.6} aria-hidden /> Saved
                    </span>
                  )}
                  {st.status === "failed" && <span className="text-danger">{st.message}</span>}
                </div>
              </li>
            );
          })}
        </ul>
        <datalist id="quick-types">
          {types.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="lg" disabled={running} onClick={() => setRows((rs) => [...rs, newRow(rs[rs.length - 1]?.type ?? "")])}>
            <Plus aria-hidden /> Add another room
          </Button>
          <Button type="button" variant="ghost" size="lg" disabled={running} onClick={() => setRows((rs) => [...rs, ...Array.from({ length: 5 }, () => newRow(rs[rs.length - 1]?.type ?? ""))])}>
            Add 5 more rows
          </Button>
        </div>
      </section>

      <div className="sticky bottom-3 z-30 rounded-2xl bg-card/95 p-3 shadow-md ring-1 ring-border backdrop-blur-sm">
        <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto]">
          <div className="min-w-0" aria-live="polite">
            {typed > 0 ? (
              <>
                <p className="num text-[14px] font-bold">
                  {doneCount} of {typed} saved
                  {failed > 0 && <span className="font-semibold text-danger"> · {failed} need attention</span>}
                </p>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-hover" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100} aria-label="Rooms saved">
                  <div className="h-full w-full origin-left rounded-full bg-[var(--verd)] transition-transform duration-[var(--duration-fast)] ease-[var(--ease-smooth-out)] motion-reduce:transition-none" style={{ transform: `scaleX(${progressPct / 100})` }} />
                </div>
              </>
            ) : (
              <p className="text-[14px] text-muted-foreground">Fill in at least one room.</p>
            )}
          </div>
          {allDone ? (
            <Button asChild size="lg">
              <Link to="/units">
                <Check aria-hidden /> Done, see my rooms
              </Link>
            </Button>
          ) : (
            <Button type="button" size="lg" disabled={running || typed === 0} onClick={() => void saveAll()}>
              {running ? "Saving…" : failed > 0 ? "Try the rest again" : `Save ${typed || ""} ${typed === 1 ? "room" : "rooms"}`.replace("  ", " ")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export function QuickAddPage() {
  const staff = getStaff();
  const rooms = useRooms();
  const refresh = useRefreshRooms();
  const [dirty, setDirty] = useState(false);
  const guard = useLeaveGuard(dirty);
  if (!canEditRooms(staff.roles)) return <OwnerOnlyNotice />;
  return (
    <PageTransition>
      <PageHeader title="Add several rooms" subtitle="The quickest way to enter all your rooms the first time." />
      {rooms.isPending ? (
        <Skeleton className="mx-auto h-72 max-w-4xl rounded-2xl" />
      ) : (
        <QuickAddView
          existing={rooms.data ?? []}
          saveOne={async (r) => {
            await createRoom(quickRowInput(r, { floor: 1, capacity: 2 }));
          }}
          onSaved={() => void refresh()}
          onDirtyChange={setDirty}
        />
      )}
      {guard.dialog}
    </PageTransition>
  );
}
