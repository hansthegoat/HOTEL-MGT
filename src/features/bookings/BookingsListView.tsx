import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { CalendarPlus, Check, DoorOpen, ChevronRight, Search, SearchX } from "lucide-react";
import { PageTransition } from "@/components/motion/PageTransition";
import { TextSwap } from "@/components/motion/TextSwap";
import { Panel } from "@/components/dashboard/Dashboard";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn, formatCedis } from "@/lib/utils";
import { depositLine, type DepositInfo } from "./deposit";
import {
  BookingTag,
  FILTERS,
  arrivalPassed,
  kindOf,
  matchesFilter,
  nightsBetween,
  nightsWord,
  type BookingFilter,
} from "./status";

export interface BookingRow {
  id: string;
  guest: string;
  guestPhone: string;
  unitName: string;
  checkIn: string;
  checkOut: string;
  status: string;
  balance: number;
  /** Deposit columns; missing before the database script is applied. */
  depositStatus?: DepositInfo["status"] | undefined;
  depositDue?: number | null | undefined;
  depositDueBy?: string | null | undefined;
}

/** The deposit words worth a line in the list: waiting, to refund, kept, released. "Paid" is quiet in the list. */
function listDeposit(r: BookingRow) {
  const line = depositLine({ status: r.depositStatus ?? "not_needed", due: r.depositDue ?? null, dueBy: r.depositDueBy ?? null });
  return line && line.tone !== "good" ? line : null;
}

const COLS = "lg:grid-cols-[1.5fr_0.9fr_1.5fr_72px_150px_128px]";
const shortRef = (id: string) => id.substring(0, 8).toUpperCase();
const day = (iso: string) => format(parseISO(iso), "d MMM");

function Balance({ r }: { r: BookingRow }) {
  const k = kindOf(r.status);
  if (r.balance > 0) return <b className="num font-bold text-danger">Owes {formatCedis(r.balance)}</b>;
  if (k === "cancelled" || k === "no_show") return <span className="text-muted-foreground">Nothing owed</span>;
  return (
    <span className="inline-flex items-center gap-1 font-semibold text-[var(--verd)]">
      <Check className="size-4" strokeWidth={2.4} aria-hidden />
      Nothing owed
    </span>
  );
}

function RowsSkeleton() {
  return (
    <div className="grid gap-3" aria-hidden>
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="grid gap-2 rounded-xl p-4 ring-1 ring-border">
          <div className="flex items-center justify-between gap-4">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-7 w-24 rounded-full" />
          </div>
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
      ))}
    </div>
  );
}

/** The booking list: find a guest fast, pick a simple filter, tap a row. Fed with data so it can be previewed. */
export function BookingsListView({
  rows,
  loading,
  error,
  retry,
  canCreate,
  onNew,
  onWalkIn,
  initialFilter,
  today = new Date(),
}: {
  rows: BookingRow[] | undefined;
  loading: boolean;
  error: boolean;
  retry: () => void;
  canCreate: boolean;
  onNew: () => void;
  /** When given, a green Walk-in button sits next to New booking. */
  onWalkIn?: () => void;
  /** From ?filter=staying in the address. */
  initialFilter?: BookingFilter | undefined;
  today?: Date;
}) {
  const [filter, setFilter] = useState<BookingFilter>(initialFilter ?? "all");
  useEffect(() => {
    if (initialFilter) setFilter(initialFilter);
  }, [initialFilter]);
  const [q, setQ] = useState("");

  const counts = useMemo(() => {
    const c = {} as Record<BookingFilter, number>;
    for (const f of FILTERS) c[f.id] = (rows ?? []).filter((r) => matchesFilter(r, f.id, today)).length;
    return c;
  }, [rows, today]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = (rows ?? []).filter(
      (r) =>
        matchesFilter(r, filter, today) &&
        (!needle || `${r.guest} ${r.unitName} ${r.guestPhone} ${shortRef(r.id)}`.toLowerCase().includes(needle)),
    );
    // Coming and current: soonest first. Finished: latest first.
    const back = filter === "past" || filter === "cancelled" || filter === "all";
    return list.sort((a, b) => (back ? b.checkIn.localeCompare(a.checkIn) : a.checkIn.localeCompare(b.checkIn)));
  }, [rows, filter, q, today]);

  const newButton: ReactNode = canCreate ? (
    <Button size="lg" variant={onWalkIn ? "outline" : "default"} onClick={onNew}>
      <CalendarPlus aria-hidden /> New booking
    </Button>
  ) : null;
  const walkInButton: ReactNode =
    canCreate && onWalkIn ? (
      <Button size="lg" onClick={onWalkIn}>
        <DoorOpen aria-hidden /> Walk-in
      </Button>
    ) : null;

  let body: ReactNode;
  if (error) body = <ErrorAlert message="Couldn't load the bookings." onRetry={retry} />;
  else if (loading || !rows) body = <RowsSkeleton />;
  else if (rows.length === 0)
    body = <EmptyState icon={CalendarPlus} title="No bookings yet. Add the first one." action={<div className="flex flex-wrap justify-center gap-2.5">{walkInButton}{newButton}</div>} />;
  else if (shown.length === 0)
    body = (
      <EmptyState
        icon={SearchX}
        title={q.trim() ? `No booking matches "${q.trim()}".` : "No bookings in this list."}
        action={
          <Button
            variant="outline"
            onClick={() => {
              setQ("");
              setFilter("all");
            }}
          >
            Show all bookings
          </Button>
        }
      />
    );
  else
    body = (
      <div key={`${filter}-${q}`} className="content-reveal overflow-hidden rounded-xl ring-1 ring-border">
        <div className={cn("hidden gap-3 bg-hover px-5 py-2.5 text-[13px] font-semibold text-muted-foreground lg:grid", COLS)}>
          <span>Guest</span>
          <span>Room</span>
          <span>Stay</span>
          <span>Nights</span>
          <span>Status</span>
          <span className="text-right">Balance</span>
        </div>
        <ul>
          {shown.map((r) => {
            const late = arrivalPassed(r, today);
            const n = nightsBetween(r.checkIn, r.checkOut);
            const dep = listDeposit(r);
            return (
              <li key={r.id} className="border-t border-border first:border-t-0">
                <Link
                  to="/reservations/$id"
                  params={{ id: r.id }}
                  className={cn(
                    "group grid min-h-16 grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 px-4 py-4 text-[15px] transition-colors duration-150 hover:bg-hover active:bg-hover lg:gap-3 lg:px-5 lg:py-3.5",
                    COLS,
                  )}
                >
                  <span className="min-w-0">
                    <b className="block truncate text-[17px] font-semibold lg:text-[15px]">{r.guest}</b>
                    {late && <span className="block text-[13px] font-semibold text-danger">Arrival date has passed</span>}
                    {dep && (
                      <span
                        className={cn(
                          "num block text-[13px] leading-snug font-semibold",
                          dep.tone === "wait" && "text-[var(--ochre-ink)]",
                          dep.tone === "bad" && "text-danger",
                          dep.tone === "quiet" && "text-muted-foreground",
                        )}
                      >
                        {dep.text}
                      </span>
                    )}
                  </span>
                  <span className="justify-self-end lg:order-5 lg:justify-self-start">
                    <BookingTag status={r.status} />
                  </span>
                  <span className="col-span-2 flex flex-wrap gap-x-2 text-[14.5px] text-muted-foreground lg:contents lg:text-[15px] lg:text-foreground">
                    <span className="lg:truncate">{r.unitName}</span>
                    <span aria-hidden className="lg:hidden">
                      ·
                    </span>
                    <span className="num">
                      {day(r.checkIn)} → {day(r.checkOut)}
                    </span>
                    <span aria-hidden className="lg:hidden">
                      ·
                    </span>
                    <span className="num lg:text-muted-foreground">{nightsWord(n)}</span>
                  </span>
                  <span className="col-span-2 flex items-center justify-between text-[14.5px] lg:order-6 lg:col-span-1 lg:justify-end lg:text-right">
                    <Balance r={r} />
                    <ChevronRight className="size-5 text-muted-foreground lg:hidden" aria-hidden />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    );

  return (
    <PageTransition>
      <div className="grid gap-5 pb-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-[30px] leading-tight font-bold sm:text-[36px]">Bookings</h1>
            <p className="mt-1 text-[16px] text-muted-foreground">
              {rows ? (
                <TextSwap>{`${rows.length} ${rows.length === 1 ? "booking" : "bookings"} in all`}</TextSwap>
              ) : (
                "Everyone who is booked, staying or has stayed."
              )}
            </p>
          </div>
          {rows && rows.length > 0 && (
            <div className="flex flex-wrap gap-2.5">
              {walkInButton}
              {newButton}
            </div>
          )}
        </div>

        <Panel title="Find a booking" icon={Search}>
          <div className="grid gap-4">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                inputMode="search"
                aria-label="Search by guest, room or phone"
                placeholder="Search guest, room or phone"
                className="h-12 pl-12 text-[16px] md:text-[16px]"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <div role="radiogroup" aria-label="Show" className="flex flex-wrap gap-2">
              {FILTERS.map((f) => {
                const on = filter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setFilter(f.id)}
                    className={cn(
                      "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-4 text-[15px] font-semibold ring-1 transition-[background-color,box-shadow,transform] duration-150 ease-out active:scale-[0.97]",
                      on
                        ? "bg-[#fbf0dc] text-[var(--ochre-ink)] ring-[var(--ochre)]"
                        : "bg-card text-foreground ring-border hover:bg-hover",
                    )}
                  >
                    {on && <Check className="size-4" strokeWidth={2.6} aria-hidden />}
                    {f.label}
                    {rows && <span className="num text-[13px] font-bold text-muted-foreground">{counts[f.id]}</span>}
                  </button>
                );
              })}
            </div>

            {body}
          </div>
        </Panel>
      </div>
    </PageTransition>
  );
}
