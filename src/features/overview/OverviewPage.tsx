import { useMemo, type CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { format, isBefore, isToday, parseISO, startOfDay } from "date-fns";
import type { LucideIcon } from "lucide-react";
import { BedDouble, CalendarCheck2, CalendarPlus, ConciergeBell, CreditCard, DoorOpen, TriangleAlert, Wallet } from "lucide-react";
import { PageTransition } from "@/components/motion/PageTransition";
import { TextSwap } from "@/components/motion/TextSwap";
import { Panel, RoomStatusRing, StatCard, WelcomeBanner } from "@/components/dashboard/Dashboard";
import { AttentionPanel } from "@/features/attention/AttentionPanel";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { type OpeningState } from "@/components/shared/RoomOpening";
import { Skeleton } from "@/components/shared/Skeleton";
import { CheckInButton, type Reservation } from "@/features/front-desk/FrontDeskActions";
import { useOperations } from "@/features/operations/use-operations";
import { getStaff } from "@/lib/auth";
import { getPayments } from "@/lib/api/finance";
import { getReservations } from "@/lib/api/reservations";
import { canVisitAny, type OperationalUnit, type Role, type UnitStatus } from "@/lib/operations";
import { cn, formatCedis as cedis } from "@/lib/utils";

/** Same mapping as the Room Board on Today, so both screens count rooms the same way. */
const openingFor: Record<UnitStatus, OpeningState> = {
  Ready: "ready",
  Occupied: "guest",
  "House Use": "guest",
  "Day Use": "guest",
  Dirty: "dirty",
  Cleaning: "cleaning",
  Cleaned: "inspect",
  Maintenance: "blocked",
  "Out of Service": "blocked",
};

type Payment = { amount: number; method: string; status: string; businessDate: string };

const num = (n: number) => new Intl.NumberFormat("en-GH", { maximumFractionDigits: 2 }).format(n);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const pill: Record<string, string> = {
  "Checked In": "bg-[#e7ecfc] text-[var(--guest)]",
  Confirmed: "bg-[#e3f4ec] text-[var(--verd)]",
  "Pending Payment": "bg-[#fbf0dc] text-[var(--ochre-ink)]",
  "No-show": "bg-[#fbe6e6] text-[var(--danger)]",
  Cancelled: "bg-[#fbe6e6] text-[var(--danger)]",
  "Checked Out": "bg-hover text-muted-foreground",
};
const pillWord: Record<string, string> = { Confirmed: "Booked" };

function BookingPill({ status }: { status: string }) {
  return (
    <span className={cn("inline-flex rounded-full px-2.5 py-1 text-[12.5px] font-bold whitespace-nowrap", pill[status] ?? "bg-hover text-muted-foreground")}>
      {pillWord[status] ?? status}
    </span>
  );
}

/** Staggered soft reveal, once, when real numbers replace the skeleton. */
const reveal = (i: number): CSSProperties => ({ animationDelay: `${i * 50}ms` });

function CardSkeleton() {
  return (
    <div className="flex items-center gap-4 rounded-2xl bg-card p-5 shadow-sm ring-1 ring-border" aria-hidden>
      <Skeleton className="size-14 shrink-0 rounded-2xl" />
      <div className="grid gap-2">
        <Skeleton className="h-7 w-24" />
        <Skeleton className="h-4 w-32" />
      </div>
    </div>
  );
}

interface Source<T> {
  data: T | undefined;
  loading: boolean;
  error: boolean;
  retry: () => void;
}

/** Owner and manager home: the day at a glance, from real data. */
export function OverviewPage() {
  const staff = getStaff();
  const res = useQuery({ queryKey: ["reservations"], queryFn: getReservations });
  const pay = useQuery({ queryKey: ["payments"], queryFn: getPayments });
  const ops = useOperations();
  return (
    <OverviewView
      name={staff.firstName}
      roles={staff.roles}
      reservations={{ data: res.data, loading: res.isPending, error: res.isError, retry: () => res.refetch() }}
      payments={{ data: pay.data, loading: pay.isPending, error: pay.isError, retry: () => pay.refetch() }}
      units={{ data: ops.data?.units, loading: ops.isPending, error: ops.isError, retry: () => ops.refetch() }}
    />
  );
}

/** The screen itself, fed with data so it can be previewed and tested without a session. */
export function OverviewView({
  name,
  roles,
  reservations,
  payments,
  units,
}: {
  name: string;
  roles: readonly Role[];
  reservations: Source<Reservation[]>;
  payments: Source<Payment[]>;
  units: Source<OperationalUnit[]>;
}) {
  const today = format(new Date(), "yyyy-MM-dd");

  const day = useMemo(() => {
    const rs = reservations.data;
    if (!rs) return undefined;
    const start = startOfDay(new Date());
    const inHouse = rs.filter((r) => r.status === "Checked In");
    const arriving = rs.filter((r) => r.status === "Confirmed" && isToday(parseISO(r.checkIn)));
    const leaving = inHouse.filter((r) => isToday(parseISO(r.checkOut)) || isBefore(parseISO(r.checkOut), start));
    const late = inHouse.filter((r) => isBefore(parseISO(r.checkOut), start)).length;
    const owing = inHouse.filter((r) => r.balance > 0);
    const owed = owing.reduce((s, r) => s + r.balance, 0);
    const recent = [...rs].sort((a, b) => b.checkIn.localeCompare(a.checkIn)).slice(0, 5);
    return { arriving, leaving, late, owing: owing.length, owed, recent };
  }, [reservations.data]);

  const taken = useMemo(() => {
    const ps = payments.data;
    if (!ps) return undefined;
    const todays = ps.filter((p) => p.status === "Confirmed" && p.businessDate === today);
    const by = new Map<string, number>();
    for (const p of todays) by.set(p.method, (by.get(p.method) ?? 0) + p.amount);
    return { total: todays.reduce((s, p) => s + p.amount, 0), by: [...by] };
  }, [payments.data, today]);

  const rooms = useMemo(() => {
    const us = units.data;
    if (!us) return undefined;
    const counts: Partial<Record<OpeningState, number>> = {};
    for (const u of us) counts[openingFor[u.status]] = (counts[openingFor[u.status]] ?? 0) + 1;
    return { counts, total: us.length, taken: counts.guest ?? 0, free: counts.ready ?? 0 };
  }, [units.data]);

  const actions = [
    { icon: CalendarPlus, tone: "gold", label: "New booking", to: "/reservations" },
    { icon: DoorOpen, tone: "purple", label: "Walk-in", to: "/front-desk", search: { walkin: "1" } },
    { icon: Wallet, tone: "green", label: "Take payment", to: "/reservations", search: { filter: "staying" } },
    { icon: TriangleAlert, tone: "blue", label: "Report a fault", to: "/maintenance/new" },
  ] as const;
  const allowed = actions.filter((a) => canVisitAny(roles, a.to));

  const dateWords = format(new Date(), "EEEE d MMMM");
  const line = day
    ? `It's ${dateWords}: ${plural(day.arriving.length, "guest arrives", "guests arrive")} and ${plural(day.leaving.length, "leaves", "leave")} today.`
    : `Here's what's happening at Megalos Charis Inn on ${dateWords}.`;

  const cardError = (s: Source<unknown>, msg: string) => (
    <div className="flex items-center">
      <div className="w-full">
        <ErrorAlert message={msg} onRetry={s.retry} />
      </div>
    </div>
  );

  return (
    <PageTransition>
      <div className="grid gap-5 pb-10">
        <WelcomeBanner name={name} line={line} />

        <AttentionPanel />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {units.error ? (
            cardError(units, "Couldn't load the rooms.")
          ) : !rooms ? (
            <CardSkeleton />
          ) : (
            <div className="content-reveal [&>div]:h-full" style={reveal(0)}>
              <StatCard
                icon={BedDouble}
                tone="green"
                value={<TextSwap>{`${rooms.taken} of ${rooms.total}`}</TextSwap>}
                label="Rooms taken tonight"
                note={`${rooms.free} free to sell`}
                noteTone="good"
              />
            </div>
          )}

          {reservations.error ? (
            cardError(reservations, "Couldn't load bookings.")
          ) : !day ? (
            <CardSkeleton />
          ) : (
            <div className="content-reveal [&>div]:h-full" style={reveal(1)}>
              <StatCard
                icon={ConciergeBell}
                tone="blue"
                value={<TextSwap>{`${day.arriving.length} · ${day.leaving.length}`}</TextSwap>}
                label="Arriving · leaving today"
                {...(day.late ? { note: `${plural(day.late, "guest is", "guests are")} late leaving`, noteTone: "bad" as const } : {})}
              />
            </div>
          )}

          {payments.error ? (
            cardError(payments, "Couldn't load payments.")
          ) : !taken ? (
            <CardSkeleton />
          ) : (
            <div className="content-reveal [&>div]:h-full" style={reveal(2)}>
              <StatCard
                icon={Wallet}
                tone="gold"
                value={<TextSwap>{cedis(taken.total)}</TextSwap>}
                label="Taken today"
                note={taken.by.length ? taken.by.map(([m, n]) => `${m} ${num(n)}`).join(" · ") : "Nothing taken yet"}
              />
            </div>
          )}

          {reservations.error ? (
            cardError(reservations, "Couldn't load bookings.")
          ) : !day ? (
            <CardSkeleton />
          ) : (
            <div className="content-reveal [&>div]:h-full" style={reveal(3)}>
              <StatCard
                icon={CreditCard}
                tone="red"
                value={<TextSwap>{cedis(day.owed)}</TextSwap>}
                label="Still owed"
                note={day.owing ? plural(day.owing, "guest", "guests") : "No guest owes anything"}
                noteTone={day.owing ? "bad" : "good"}
              />
            </div>
          )}
        </div>

        <div className="grid items-start gap-5 xl:grid-cols-[1.4fr_1fr]">
          <Panel
            title="Recent bookings"
            icon={CalendarPlus}
            action={
              <Link to="/reservations" className="text-[15px] font-semibold text-[var(--guest)] underline-offset-4 hover:underline">
                View all
              </Link>
            }
          >
            {reservations.error ? (
              <ErrorAlert message="Couldn't load bookings." onRetry={reservations.retry} />
            ) : !day ? (
              <div className="grid gap-3" aria-hidden>
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-11 w-full rounded-lg" />
                ))}
              </div>
            ) : day.recent.length === 0 ? (
              <EmptyState icon={CalendarPlus} title="No bookings yet" />
            ) : (
              <div className="content-reveal overflow-hidden rounded-xl ring-1 ring-border">
                <div className="hidden grid-cols-[1.4fr_1fr_0.8fr_112px] gap-3 bg-hover px-4 py-2.5 text-[13px] font-semibold text-muted-foreground sm:grid">
                  <span>Guest</span>
                  <span>Room</span>
                  <span>Arrives</span>
                  <span className="text-right">Status</span>
                </div>
                <ul>
                  {day.recent.map((r) => (
                    <li key={r.id} className="border-t border-border first:border-t-0 sm:first:border-t">
                      <Link
                        to="/reservations/$id"
                        params={{ id: r.id }}
                        className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5 px-4 py-3 text-[15px] transition-colors duration-150 hover:bg-hover active:bg-hover sm:grid-cols-[1.4fr_1fr_0.8fr_112px] sm:gap-3"
                      >
                        <b className="truncate font-semibold">{r.guest}</b>
                        <span className="row-span-2 justify-self-end self-center sm:order-4 sm:row-span-1">
                          <BookingPill status={r.status} />
                        </span>
                        <span className="text-[13px] text-muted-foreground sm:order-2 sm:truncate sm:text-[15px] sm:text-foreground">
                          {r.unitName}
                          <span className="num sm:hidden"> · arrives {format(parseISO(r.checkIn), "d MMM")}</span>
                        </span>
                        <span className="num hidden sm:order-3 sm:block">{format(parseISO(r.checkIn), "d MMM")}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>

          <Panel title="Room status" icon={BedDouble}>
            {units.error ? (
              <ErrorAlert message="Couldn't load the rooms." onRetry={units.retry} />
            ) : !rooms ? (
              <div className="flex flex-wrap items-center gap-6" aria-hidden>
                <Skeleton className="size-[150px] rounded-full" />
                <div className="grid flex-1 gap-3">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="h-5 w-full" />
                  ))}
                </div>
              </div>
            ) : rooms.total === 0 ? (
              <EmptyState icon={BedDouble} title="No rooms are set up yet" />
            ) : (
              <div className="content-reveal">
                <RoomStatusRing counts={rooms.counts} />
              </div>
            )}
          </Panel>
        </div>

        {day && day.arriving.length > 0 && (
          <Panel title="Arriving today" icon={CalendarCheck2}>
            <ul className="content-reveal grid gap-2">
              {day.arriving.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-3 py-2 ring-1 ring-border">
                  <span className="min-w-36 flex-1">
                    <b className="block text-[15px]">{r.guest}</b>
                    <span className="text-[13px] text-muted-foreground">{r.unitName}</span>
                  </span>
                  <CheckInButton r={r} size="sm" />
                </li>
              ))}
            </ul>
          </Panel>
        )}

        {allowed.length > 0 && (
          <Panel title="Quick actions">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {allowed.map((a) => (
                <QuickTile key={a.label} icon={a.icon} tone={a.tone} label={a.label} to={a.to} search={"search" in a ? a.search : undefined} />
              ))}
            </div>
          </Panel>
        )}
      </div>
    </PageTransition>
  );
}

const TILE_TONE = {
  green: "bg-[#e3f4ec] text-[var(--verd)]",
  blue: "bg-[#e7ecfc] text-[var(--guest)]",
  gold: "bg-[#fbf0dc] text-[var(--ochre-ink)]",
  purple: "bg-[#efe9fa] text-[var(--sand)]",
  red: "bg-[#fbe6e6] text-[var(--danger)]",
} as const;

/** Same tile as the dashboard's QuickAction, but it can carry a search param (Walk-in opens the dialog, Take payment filters the list). */
function QuickTile({
  icon: Icon,
  label,
  tone,
  to,
  search,
}: {
  icon: LucideIcon;
  label: string;
  tone: keyof typeof TILE_TONE;
  to: string;
  search?: Record<string, string> | undefined;
}) {
  const [bg, ink] = TILE_TONE[tone].split(" ");
  return (
    <Link
      to={to}
      {...(search ? { search } : {})}
      className={cn(
        "flex min-h-[112px] flex-col items-center justify-center gap-2.5 rounded-2xl p-3 text-center text-[15px] leading-tight font-semibold text-foreground",
        "transition-[transform,box-shadow] duration-150 ease-out hover:shadow-md active:scale-[0.97]",
        bg,
      )}
    >
      <Icon className={cn("size-8", ink)} strokeWidth={1.8} aria-hidden />
      {label}
    </Link>
  );
}
