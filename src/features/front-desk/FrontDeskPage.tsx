import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { differenceInCalendarDays, format, isBefore, isToday, parseISO, startOfDay } from "date-fns";
import { ArrowRight } from "lucide-react";
import { PageTransition } from "@/components/motion/PageTransition";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { useOperations } from "@/features/operations/use-operations";
import { getReservations } from "@/lib/api/reservations";
import type { OperationalUnit } from "@/lib/operations";
import { formatCurrency } from "@/lib/utils";
import { CheckInButton, CheckOutButton, type Reservation } from "./FrontDeskActions";
import { RoomBoard, StampLegend } from "./RoomBoard";

/** Reception's home: every room at a glance, and today's arrivals and departures. */
export function FrontDeskPage() {
  const q = useQuery({ queryKey: ["reservations"], queryFn: getReservations });
  const ops = useOperations();
  return (
    <TodayView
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

/** The Today screen itself, fed with data so it can be previewed and tested without a session. */
export function TodayView({
  reservations,
  units,
  reservationsLoading,
  loading,
  error,
  onRetry,
}: {
  reservations: Reservation[] | undefined;
  units: OperationalUnit[] | undefined;
  reservationsLoading: boolean;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}) {
  const now = new Date();
  const q = { data: reservations, isPending: reservationsLoading };

  const { arriving, leaving, inHouse } = useMemo(() => {
    const rs = reservations ?? [];
    const today = startOfDay(new Date());
    return {
      arriving: rs.filter((r) => r.status === "Confirmed" && isToday(parseISO(r.checkIn))),
      leaving: rs.filter(
        (r) => r.status === "Checked In" && (isToday(parseISO(r.checkOut)) || isBefore(parseISO(r.checkOut), today)),
      ),
      inHouse: rs.filter((r) => r.status === "Checked In"),
    };
  }, [reservations]);

  const unitReady = (unitId: string) => units?.find((u) => u.id === unitId)?.status === "Ready";

  return (
    <PageTransition>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <div>
          <h1 className="font-serif text-[36px] leading-none font-semibold tracking-[-0.01em] text-[var(--brand-maroon)]">
            Today
          </h1>
          <p className="mt-1.5 text-[15px] text-muted-foreground">{format(now, "EEEE d MMMM yyyy")}</p>
        </div>
        {q.data && (
          <p className="num text-[15px]">
            <span className="font-semibold">{arriving.length}</span> arriving
            <span className="mx-2 text-[var(--brand-grey)]">·</span>
            <span className="font-semibold">{leaving.length}</span> leaving
            <span className="mx-2 text-[var(--brand-grey)]">·</span>
            <span className="font-semibold">{inHouse.length}</span> staying
          </p>
        )}
      </header>

      {error && (
        <div className="mb-6">
          <ErrorAlert message="Today's rooms and guests could not be loaded." onRetry={onRetry} />
        </div>
      )}

      {/* Lists first in reading order: above the board on tablets/phones, a right rail from 1024px */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-2 lg:col-start-2 lg:row-start-1 lg:grid-cols-[minmax(0,1fr)]">
          <GuestList
            title="Arriving today"
            empty="Nobody else is arriving today."
            rows={arriving}
            loading={q.isPending}
            detail={(r) => {
              const nights = differenceInCalendarDays(parseISO(r.checkOut), parseISO(r.checkIn));
              return `${r.unitName} · ${nights} ${nights === 1 ? "night" : "nights"}`;
            }}
            action={(r) =>
              unitReady(r.unitId) ? (
                <CheckInButton r={r} size="sm" />
              ) : (
                <span className="shrink-0 text-right text-[13px] font-semibold text-warning">Room not ready</span>
              )
            }
          />
          <GuestList
            title="Leaving today"
            empty="Nobody else is leaving today."
            rows={leaving}
            loading={q.isPending}
            detail={(r) =>
              isBefore(parseISO(r.checkOut), startOfDay(new Date()))
                ? `${r.unitName} · late, due ${format(parseISO(r.checkOut), "d MMM")}`
                : r.unitName
            }
            action={(r) => <CheckOutButton r={r} size="sm" />}
          />
          <Link
            to="/reservations"
            className="inline-flex items-center gap-1.5 self-start text-[14px] font-semibold text-[var(--brand-maroon)] underline-offset-4 hover:underline"
          >
            All bookings <ArrowRight className="size-4" />
          </Link>
          <section aria-label="What the stamps mean" className="hidden lg:block">
            <h2 className="mb-3 font-serif text-[18px] font-semibold">What the stamps mean</h2>
            <StampLegend className="flex-col items-start" />
          </section>
        </div>

        <section aria-labelledby="rooms-heading" className="lg:col-start-1 lg:row-start-1">
          <h2 id="rooms-heading" className="sr-only">
            Rooms
          </h2>
          {loading ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(236px,100%),1fr))] gap-px">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-[180px] rounded-none" />
              ))}
            </div>
          ) : (
            <RoomBoard units={units ?? []} reservations={reservations ?? []} />
          )}
        </section>
      </div>
    </PageTransition>
  );
}

function GuestList({
  title,
  empty,
  rows,
  loading,
  detail,
  action,
}: {
  title: string;
  empty: string;
  rows: Reservation[];
  loading: boolean;
  detail: (r: Reservation) => string;
  action: (r: Reservation) => React.ReactNode;
}) {
  return (
    <section aria-label={title}>
      <h2 className="mb-3 flex items-baseline gap-2 font-serif text-[22px] font-semibold">
        {title}
        {!loading && <span className="num font-sans text-[15px] font-semibold text-muted-foreground">{rows.length}</span>}
      </h2>
      {loading ? (
        <Skeleton className="h-[72px] rounded-md" />
      ) : !rows.length ? (
        <p className="border-t border-border pt-3 text-[14px] text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <Link
                  to="/reservations/$id"
                  params={{ id: r.id }}
                  className="block truncate font-serif text-[18px] leading-tight font-semibold hover:underline"
                >
                  {r.guest}
                </Link>
                <p className="truncate text-[13px] text-muted-foreground">{detail(r)}</p>
                {r.balance > 0 && (
                  <p className="num text-[16px] font-bold text-warning">Owes {formatCurrency(r.balance)}</p>
                )}
              </div>
              {action(r)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
