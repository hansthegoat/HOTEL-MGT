import { useMemo } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { differenceInCalendarDays, format, isBefore, isToday, parseISO, startOfDay } from "date-fns";
import { AlertTriangle, ArrowRight, BedDouble, Clock, DoorOpen, LogIn, LogOut, Users, type LucideIcon } from "lucide-react";
import { PageTransition } from "@/components/motion/PageTransition";
import { Panel } from "@/components/dashboard/Dashboard";
import { SeenMark, useHeldChanges } from "@/components/shared/Changed";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { useOperations } from "@/features/operations/use-operations";
import { getReservations } from "@/lib/api/reservations";
import type { OperationalUnit } from "@/lib/operations";
import { cn, formatCurrency } from "@/lib/utils";
import { getStaff } from "@/lib/auth";
import { FRONT_OFFICE } from "@/features/bookings/status";
import { WalkInButton } from "@/features/walkin/WalkInDialog";
import { CheckInButton, CheckOutButton, type Reservation } from "./FrontDeskActions";
import { OpeningKey, RoomBoard } from "./RoomBoard";

/** Reception's home: every room at a glance, and today's arrivals and departures. */
export function FrontDeskPage() {
  const q = useQuery({ queryKey: ["reservations"], queryFn: getReservations });
  const ops = useOperations();
  const nav = useNavigate();
  const walkin = (useSearch({ strict: false }) as { walkin?: string }).walkin === "1";
  const canWalkIn = getStaff().roles.some((x) => (FRONT_OFFICE as readonly string[]).includes(x));
  return (
    <TodayView
      canWalkIn={canWalkIn}
      walkInOpen={walkin ? true : undefined}
      onWalkInOpenChange={(o) => {
        // Closing a dialog that was opened by the link clears ?walkin=1 so a refresh does not reopen it
        if (!o && walkin) void nav({ to: "/front-desk", search: {}, replace: true });
      }}
      reservations={q.data}
      units={ops.data?.units}
      reservationsLoading={q.isPending}
      loading={q.isPending || ops.isPending}
      error={q.isError || ops.isError}
      onRetry={() => {
        q.refetch();
        ops.refetch();
      }}
    />
  );
}

const timeOf = (t: string | undefined) => (t && /^\d{1,2}:\d{2}/.test(t) ? t.padStart(5, "0").slice(0, 5) : "99:99");

/** The Today screen itself, fed with data so it can be previewed and tested without a session. */
export function TodayView({
  reservations,
  units,
  reservationsLoading,
  loading,
  error,
  onRetry,
  canWalkIn = false,
  walkInOpen,
  onWalkInOpenChange,
}: {
  canWalkIn?: boolean;
  walkInOpen?: boolean | undefined;
  onWalkInOpenChange?: (open: boolean) => void;
  reservations: Reservation[] | undefined;
  units: OperationalUnit[] | undefined;
  reservationsLoading: boolean;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}) {
  const now = new Date();

  const { arriving, leaving, inHouse } = useMemo(() => {
    const rs = reservations ?? [];
    const today = startOfDay(new Date());
    const late = (r: Reservation) => isBefore(parseISO(r.checkOut), today);
    return {
      arriving: rs
        .filter((r) => r.status === "Confirmed" && isToday(parseISO(r.checkIn)))
        .sort((a, b) => timeOf(a.arrivalTime).localeCompare(timeOf(b.arrivalTime))),
      // Late departures first (oldest first), then today's by departure time
      leaving: rs
        .filter((r) => r.status === "Checked In" && (isToday(parseISO(r.checkOut)) || late(r)))
        .sort(
          (a, b) =>
            Number(late(b)) - Number(late(a)) ||
            a.checkOut.localeCompare(b.checkOut) ||
            timeOf(a.departureTime).localeCompare(timeOf(b.departureTime)),
        ),
      inHouse: rs.filter((r) => r.status === "Checked In"),
    };
  }, [reservations]);

  const unitReady = (unitId: string) => units?.find((u) => u.id === unitId)?.status === "Ready";

  // Rows that changed since the screen loaded stay gold until Seen
  const arrivingSig = useMemo(
    () =>
      arriving.map((r) => ({
        id: r.id,
        sig: `${units?.find((u) => u.id === r.unitId)?.status === "Ready"}|${r.unitId}|${r.arrivalTime}|${r.guest}`,
      })),
    [arriving, units],
  );
  const leavingSig = useMemo(
    () => leaving.map((r) => ({ id: r.id, sig: `${r.unitId}|${r.departureTime}|${r.checkOut}|${r.balance}` })),
    [leaving],
  );
  const heldArriving = useHeldChanges("today-arriving", units ? arrivingSig : undefined, (x) => x.id, (x) => x.sig);
  const heldLeaving = useHeldChanges("today-leaving", leavingSig, (x) => x.id, (x) => x.sig);

  const listsFailed = error && !reservations;

  return (
    <PageTransition>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h1 className="font-display text-[26px] leading-tight font-bold tracking-[-0.02em] sm:text-[30px]">Today</h1>
          <p className="mt-1 text-[15px] text-muted-foreground">{format(now, "EEEE d MMMM yyyy")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        {canWalkIn && <WalkInButton open={walkInOpen} onOpenChange={onWalkInOpenChange} />}
        <ul aria-label="Today in numbers" className="flex flex-wrap gap-2">
          <CountChip icon={LogIn} tone="bg-[#e3f4ec] text-[var(--verd)]" value={reservations ? arriving.length : undefined} label="arriving" />
          <CountChip icon={LogOut} tone="bg-[#fbf0dc] text-[var(--ochre-ink)]" value={reservations ? leaving.length : undefined} label="leaving" />
          <CountChip icon={Users} tone="bg-[#e7ecfc] text-[var(--guest)]" value={reservations ? inHouse.length : undefined} label="staying" />
        </ul>
        </div>
      </header>

      {error && (
        <div className="mb-6">
          <ErrorAlert message="Today's rooms and guests could not be loaded." onRetry={onRetry} />
        </div>
      )}

      {/* Lists first in reading order: above the rooms on tablets and phones, a left column from 1280px */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[380px_minmax(0,1fr)]">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)]">
          <GuestList
            title="Arriving"
            label="Arriving today"
            icon={LogIn}
            empty="Nobody else is arriving today."
            rows={arriving}
            loading={reservationsLoading}
            failed={listsFailed}
            time={(r) => r.arrivalTime}
            detail={(r) => {
              const nights = differenceInCalendarDays(parseISO(r.checkOut), parseISO(r.checkIn));
              return `${r.unitName} · ${nights} ${nights === 1 ? "night" : "nights"}`;
            }}
            held={heldArriving}
            action={(r) =>
              unitReady(r.unitId) ? (
                <CheckInButton r={r} size="sm" />
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1.5 text-[13px] font-bold text-warning">
                  <Clock className="size-3.5" strokeWidth={2.2} aria-hidden />
                  Room not ready
                </span>
              )
            }
          />
          <GuestList
            title="Leaving"
            label="Leaving today"
            icon={LogOut}
            empty="Nobody else is leaving today."
            rows={leaving}
            loading={reservationsLoading}
            failed={listsFailed}
            time={(r) => r.departureTime}
            late={(r) => isBefore(parseISO(r.checkOut), startOfDay(new Date()))}
            detail={(r) => r.unitName}
            held={heldLeaving}
            action={(r) => <CheckOutButton r={r} size="sm" />}
          />
          <Link
            to="/reservations"
            className="inline-flex h-10 items-center gap-1.5 self-start rounded-md text-[14px] font-semibold text-[var(--guest)] underline-offset-4 hover:underline md:col-span-2 xl:col-span-1"
          >
            All bookings <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>

        <Panel title="Rooms" icon={BedDouble} className="xl:col-start-2 xl:row-start-1">
          <section aria-label="Rooms">
            {loading ? (
              <div aria-hidden className="grid grid-cols-[repeat(auto-fill,minmax(min(210px,100%),1fr))] gap-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-[196px] rounded-xl" />
                ))}
              </div>
            ) : error && !units ? (
              <p className="py-8 text-center text-[14px] text-muted-foreground">Rooms could not be loaded. Use Retry above.</p>
            ) : (
              <RoomBoard units={units ?? []} reservations={reservations ?? []} />
            )}
          </section>
          <div className="mt-5 border-t border-border pt-4">
            <OpeningKey />
          </div>
        </Panel>
      </div>
    </PageTransition>
  );
}

function CountChip({ icon: Icon, tone, value, label }: { icon: LucideIcon; tone: string; value: number | undefined; label: string }) {
  return (
    <li className="flex h-12 items-center gap-2.5 rounded-xl bg-card pr-4 pl-1.5 shadow-xs ring-1 ring-border">
      <span className={cn("grid size-9 place-items-center rounded-lg", tone)}>
        <Icon className="size-[18px]" strokeWidth={2} aria-hidden />
      </span>
      <span className="flex items-baseline gap-1.5">
        <b className="font-display num text-[22px] leading-none font-bold">{value ?? "–"}</b>
        <span className="text-[14px] text-muted-foreground">{label}</span>
      </span>
    </li>
  );
}

function GuestList({
  title,
  label,
  icon,
  empty,
  rows,
  loading,
  failed,
  time,
  late,
  detail,
  held,
  action,
}: {
  title: string;
  label: string;
  icon: LucideIcon;
  empty: string;
  rows: Reservation[];
  loading: boolean;
  failed: boolean;
  time: (r: Reservation) => string | undefined;
  late?: (r: Reservation) => boolean;
  detail: (r: Reservation) => string;
  held: { isChanged: (id: string) => boolean; seen: (id: string) => void };
  action: (r: Reservation) => React.ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <section aria-label={label}>
      <Panel
        title={title}
        icon={icon}
        action={!loading && !failed ? <span className="num rounded-md bg-hover px-2 py-0.5 text-[13px] font-semibold text-muted-foreground">{rows.length}</span> : undefined}
      >
        {loading ? (
          <div aria-hidden className="space-y-2.5">
            <Skeleton className="h-[68px] rounded-xl" />
            <Skeleton className="h-[68px] rounded-xl" />
          </div>
        ) : failed ? (
          <p className="text-[14px] text-muted-foreground">This list could not be loaded. Use Retry above.</p>
        ) : !rows.length ? (
          <p className="flex items-center gap-2 text-[14px] text-muted-foreground">
            <DoorOpen className="size-4 shrink-0" aria-hidden />
            {empty}
          </p>
        ) : (
          <ul className="-mx-1 space-y-1">
            <AnimatePresence initial={false} mode="popLayout">
              {rows.map((r) => {
                const changed = held.isChanged(r.id);
                const isLate = late?.(r) ?? false;
                const t = time(r);
                return (
                  <motion.li
                    key={r.id}
                    layout={reduce ? false : "position"}
                    exit={{ opacity: reduce ? 1 : 0 }}
                    transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                    className={cn("change-fade flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-2 py-2.5", changed && "changed")}
                  >
                    <div className="min-w-0 flex-1 basis-40">
                      <Link
                        to="/reservations/$id"
                        params={{ id: r.id }}
                        className="block truncate text-[16px] leading-tight font-bold hover:underline"
                      >
                        {r.guest}
                      </Link>
                      <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                        {detail(r)}
                        {timeOf(t) !== "99:99" && <span className="num"> · {timeOf(t)}</span>}
                      </p>
                      {isLate && (
                        <p className="mt-0.5 flex items-center gap-1.5 text-[13px] font-bold text-danger">
                          <AlertTriangle className="size-3.5 shrink-0" strokeWidth={2.2} aria-hidden />
                          Late, due {format(parseISO(r.checkOut), "d MMM")}
                        </p>
                      )}
                      {r.balance > 0 && <p className="num mt-0.5 text-[15px] font-bold text-danger">Owes {formatCurrency(r.balance)}</p>}
                      {changed && <SeenMark className="mt-1.5" onSeen={() => held.seen(r.id)} />}
                    </div>
                    {action(r)}
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        )}
      </Panel>
    </section>
  );
}
