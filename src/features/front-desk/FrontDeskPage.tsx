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
import { cn, formatCurrency } from "@/lib/utils";
import { CheckInButton, CheckOutButton, type Reservation } from "./FrontDeskActions";
import { RoomBoard } from "./RoomBoard";

/** Reception's home: every room at a glance, and today's arrivals and departures. */
export function FrontDeskPage() {
  const q = useQuery({ queryKey: ["reservations"], queryFn: getReservations });
  const ops = useOperations();
  const now = new Date();

  const { arriving, leaving, inHouse } = useMemo(() => {
    const rs = q.data ?? [];
    const today = startOfDay(new Date());
    return {
      arriving: rs.filter((r) => r.status === "Confirmed" && isToday(parseISO(r.checkIn))),
      leaving: rs.filter(
        (r) => r.status === "Checked In" && (isToday(parseISO(r.checkOut)) || isBefore(parseISO(r.checkOut), today)),
      ),
      inHouse: rs.filter((r) => r.status === "Checked In"),
    };
  }, [q.data]);

  const loading = q.isPending || ops.isPending;
  const unitReady = (unitId: string) => ops.data?.units.find((u) => u.id === unitId)?.status === "Ready";

  return (
    <PageTransition>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <div>
          <h1 className="font-serif text-[40px] leading-none font-semibold tracking-[-0.01em] text-[var(--brand-maroon)]">
            Today
          </h1>
          <p className="mt-2 text-[15px] text-muted-foreground">{format(now, "EEEE d MMMM yyyy")}</p>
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

      {(q.isError || ops.isError) && (
        <div className="mb-6">
          <ErrorAlert
            message="Today's rooms and guests could not be loaded."
            onRetry={() => {
              q.refetch();
              ops.refetch();
            }}
          />
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-10 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section aria-labelledby="rooms-heading">
          <h2 id="rooms-heading" className="mb-3 font-serif text-[22px] font-semibold">
            Rooms
          </h2>
          {loading ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(232px,100%),1fr))] gap-[22px]">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-[200px] rounded-[2px]" />
              ))}
            </div>
          ) : (
            <RoomBoard units={ops.data?.units ?? []} reservations={q.data ?? []} />
          )}
        </section>

        <div className="flex flex-col gap-10">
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
                ? `${r.unitName} · should have left ${format(parseISO(r.checkOut), "d MMM")}`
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
        </div>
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
                  className="block truncate text-[15px] font-semibold hover:underline"
                >
                  {r.guest}
                </Link>
                <p className="truncate text-[13px] text-muted-foreground">{detail(r)}</p>
                {r.balance > 0 && (
                  <p className={cn("num text-[13px] font-semibold text-warning")}>Owes {formatCurrency(r.balance)}</p>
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
