import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { BedDouble, BookOpen, ChevronRight, Download, Info, Moon, Percent, ReceiptText, Wallet } from "lucide-react";
import { PageTransition } from "@/components/motion/PageTransition";
import { Panel, StatCard } from "@/components/dashboard/Dashboard";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { exportRows } from "@/features/finance/export";
import { friendlyError } from "@/lib/errors";
import { getReportData, type ReportData } from "@/lib/api/reports";
import { cn, formatCedis } from "@/lib/utils";
import {
  accraDate,
  auditDays,
  bookings,
  moneyIn,
  occupancy,
  periodFor,
  roomRevenue,
  stillOwed,
  type PeriodId,
} from "./calc";

const PERIODS: { id: PeriodId; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "last-month", label: "Last month" },
  { id: "custom", label: "Custom" },
];

const d1 = (n: number) => new Intl.NumberFormat("en-GH", { maximumFractionDigits: 1 }).format(n);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const day = (d: string) => format(parseISO(d), "d MMM");

export function ReportsPage() {
  const [id, setId] = useState<PeriodId>("week");
  const [custom, setCustom] = useState(() => {
    const t = accraDate(new Date());
    return { from: t, to: t };
  });
  const period = useMemo(() => periodFor(id, new Date(), custom), [id, custom]);
  const q = useQuery({
    queryKey: ["reports", period.from, period.to],
    queryFn: () => getReportData(period.from, period.to),
    retry: 1,
  });
  return (
    <ReportsView
      data={q.data}
      loading={q.isPending}
      error={q.isError ? friendlyError(q.error) : null}
      retry={() => q.refetch()}
      periodId={id}
      onPeriod={setId}
      custom={custom}
      onCustom={setCustom}
      period={period}
    />
  );
}

export function computeReport(data: ReportData, period: { from: string; to: string }, today: string) {
  return {
    money: moneyIn(data.payments, period),
    rooms: roomRevenue(data.charges, period),
    occ: occupancy(data.reservations, data.activeRooms, period),
    book: bookings(data.reservations, period),
    owed: stillOwed(data.owed),
    audit: auditDays(data.audits, period, today),
  };
}

/** Reports screen fed with data so it can be previewed. */
export function ReportsView({
  data,
  loading,
  error,
  retry,
  periodId,
  onPeriod,
  custom,
  onCustom,
  period,
  now = new Date(),
}: {
  data: ReportData | undefined;
  loading: boolean;
  error: string | null;
  retry: () => void;
  periodId: PeriodId;
  onPeriod: (p: PeriodId) => void;
  custom: { from: string; to: string };
  onCustom: (c: { from: string; to: string }) => void;
  period: { from: string; to: string };
  now?: Date;
}) {
  const today = accraDate(now);
  const r = useMemo(() => (data ? computeReport(data, period, today) : null), [data, period, today]);

  const range = period.from === period.to ? day(period.from) : `${day(period.from)} to ${day(period.to)}`;

  return (
    <PageTransition>
      <div className="grid gap-5 pb-10">
        <div>
          <h1 className="font-display text-[30px] leading-tight font-bold sm:text-[36px]">Reports</h1>
          <p className="mt-1 text-[16px] text-muted-foreground">
            Real figures from the bookings, bills and payments. <span className="num">{range}</span>
          </p>
        </div>

        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="group" aria-label="Period">
          <div className="flex w-max gap-2">
            {PERIODS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onPeriod(p.id)}
                aria-pressed={periodId === p.id}
                className={cn(
                  "min-h-11 rounded-full px-4 text-[15px] font-semibold ring-1 transition-colors duration-150",
                  periodId === p.id ? "bg-primary text-primary-foreground ring-primary" : "bg-card ring-border hover:bg-hover",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        {periodId === "custom" && (
          <div className="flex flex-wrap items-end gap-3">
            {(["from", "to"] as const).map((k) => (
              <label key={k} className="grid gap-1 text-[14px] font-semibold text-muted-foreground">
                {k === "from" ? "From" : "To"}
                <input
                  type="date"
                  max={today}
                  value={custom[k]}
                  onChange={(e) => e.target.value && onCustom({ ...custom, [k]: e.target.value })}
                  className="num min-h-11 rounded-xl bg-card px-3 text-[16px] text-foreground ring-1 ring-border"
                />
              </label>
            ))}
          </div>
        )}

        {error ? (
          <ErrorAlert message={`Couldn't load the reports. ${error}`} onRetry={retry} />
        ) : loading || !r || !data ? (
          <ReportsSkeleton />
        ) : (
          <Sections r={r} data={data} period={period} />
        )}
      </div>
    </PageTransition>
  );
}

type Computed = ReturnType<typeof computeReport>;

function Sections({ r, data, period }: { r: Computed; data: ReportData; period: { from: string; to: string } }) {
  const { money, rooms, occ, book, owed, audit } = r;
  const nothing = money.confirmed.length === 0 && rooms.nights === 0 && book.newCount === 0 && occ.occupied === 0;

  return (
    <div className="grid gap-5">
      {nothing && (
        <p className="rounded-2xl bg-card px-5 py-4 text-[15px] text-muted-foreground ring-1 ring-border">
          Nothing was recorded in this period yet. Figures below only count what is in the system.
        </p>
      )}

      <Panel
        title="Money in"
        icon={Wallet}
        action={
          <CsvButton
            label="Download payments"
            disabled={money.confirmed.length === 0}
            onClick={() =>
              exportRows(
                `payments-${period.from}-to-${period.to}`,
                money.confirmed.map((p) => ({
                  date: accraDate(p.at),
                  guest: p.guest,
                  method: p.method,
                  amount: p.amount,
                  status: p.status,
                })),
              )
            }
          />
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard icon={Wallet} tone="green" value={formatCedis(money.confirmedTotal)} label="Confirmed payments" note={plural(money.confirmed.length, "payment", "payments")} />
          <StatCard
            icon={Wallet}
            tone="gold"
            value={formatCedis(money.waitingTotal)}
            label="Waiting to be confirmed"
            note={money.waitingCount ? plural(money.waitingCount, "payment", "payments") : "Nothing waiting"}
          />
        </div>
        <ul className="mt-4 grid gap-2 sm:grid-cols-3">
          {money.byMethod.map((m) => (
            <li key={m.id} className="flex items-baseline justify-between gap-3 rounded-xl px-4 py-3 ring-1 ring-border">
              <span className="text-[15px] font-semibold">{m.label}</span>
              <span className="text-right">
                <b className="num block text-[17px]">{formatCedis(m.total)}</b>
                <span className="num text-[13px] text-muted-foreground">{plural(m.count, "payment", "payments")}</span>
              </span>
            </li>
          ))}
        </ul>
        {money.confirmedTotal > 0 && money.byDay.length > 1 && <DayBars days={money.byDay} />}
      </Panel>

      <Panel title="Rooms" icon={BedDouble}>
        <div className="grid gap-4 md:grid-cols-3">
          <StatCard
            icon={ReceiptText}
            tone="blue"
            value={formatCedis(rooms.revenue)}
            label="Room revenue"
            note={plural(rooms.nights, "room-night charged", "room-nights charged")}
          />
          <StatCard
            icon={ReceiptText}
            tone="gold"
            value={rooms.adr === null ? "None yet" : formatCedis(rooms.adr)}
            label="Average rate per night"
            note={rooms.adr === null ? "No nights charged" : "Revenue ÷ room-nights charged"}
          />
          <StatCard
            icon={Percent}
            tone="purple"
            value={occ.rate === null ? "None yet" : `${d1(occ.rate)}%`}
            label="Occupancy"
            note={occ.available > 0 ? `${occ.occupied} of ${occ.available} room-nights` : "No active rooms"}
          />
        </div>
        <p className="mt-4 flex items-start gap-2 text-[13.5px] text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Occupancy = room-nights with a guest checked in or out ÷ (active rooms × days in the period, up to today).
            Revenue counts the nightly room charges posted in the period.
          </span>
        </p>
      </Panel>

      <Panel
        title="Bookings"
        icon={BookOpen}
        action={
          <CsvButton
            label="Download bookings"
            disabled={book.created.length === 0}
            onClick={() =>
              exportRows(
                `bookings-${period.from}-to-${period.to}`,
                book.created.map((b) => ({
                  booked_on: accraDate(b.createdAt),
                  guest: b.guest,
                  room: b.unit,
                  check_in: b.checkIn,
                  check_out: b.checkOut,
                  status: b.status,
                })),
              )
            }
          />
        }
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard icon={BookOpen} tone="blue" value={book.newCount} label="New bookings" note={`${book.sameDay} same day, ${book.advance} in advance`} />
          <StatCard icon={BookOpen} tone="red" value={book.cancelled} label="Cancellations" />
          <StatCard icon={BookOpen} tone="red" value={book.noShows} label="No-shows" />
          <StatCard
            icon={Moon}
            tone="purple"
            value={book.avgStay === null ? "None yet" : `${d1(book.avgStay)} nights`}
            label="Average stay"
            note={book.avgStay === null ? "No arrivals" : plural(book.arrivedCount, "arrival", "arrivals")}
          />
        </div>
        <p className="mt-4 flex items-start gap-2 text-[13.5px] text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            "Same day" means booked on the day of arrival, which is how walk-ins show. Average stay counts guests who
            arrived in the period and were checked in or out.
          </span>
        </p>
      </Panel>

      <Panel title="Still owed by guests who left" icon={ReceiptText}>
        {owed.rows.length === 0 ? (
          <p className="text-[15px] text-muted-foreground">No guest has left with a balance.</p>
        ) : (
          <>
            <p className="num font-display text-[28px] leading-none font-bold">{formatCedis(owed.total)}</p>
            <p className="mt-1.5 mb-3 text-[14px] text-muted-foreground">
              {plural(owed.rows.length, "guest", "guests")} checked out with a balance. This is all outstanding, not only this period.
            </p>
            <ul className="overflow-hidden rounded-xl ring-1 ring-border">
              {owed.rows.slice(0, 25).map((o) => (
                <li key={o.id} className="border-t border-border first:border-t-0">
                  <Link
                    to="/reservations/$id"
                    params={{ id: o.id }}
                    className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-hover active:bg-hover"
                  >
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[16px]">{o.guest}</b>
                      <span className="num block text-[13px] text-muted-foreground">
                        {o.unit} · left {o.checkOut ? day(o.checkOut) : ""}
                      </span>
                    </span>
                    <b className="num text-[16px] text-danger">{formatCedis(o.balance)}</b>
                    <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>

      <Panel title="Night audit" icon={Moon}>
        {audit.total === 0 ? (
          <p className="text-[15px] text-muted-foreground">No finished days in this period yet. Today's audit runs overnight.</p>
        ) : (
          <>
            <p className="num font-display text-[28px] leading-none font-bold">
              {audit.closed} of {audit.total}
            </p>
            <p className="mt-1.5 text-[15px] text-muted-foreground">
              {plural(audit.total, "day", "days")} finished; {audit.closed} closed
              {audit.notClosed.length > 0 && `, ${audit.notClosed.length} not closed`}.
            </p>
            {audit.notClosed.length > 0 && (
              <p className="num mt-2 text-[14px] font-semibold text-danger">
                Not closed: {audit.notClosed.slice(0, 12).map(day).join(", ")}
                {audit.notClosed.length > 12 ? " and more" : ""}
              </p>
            )}
          </>
        )}
      </Panel>
      {data.activeRooms === 0 && (
        <EmptyState icon={BedDouble} title="No active rooms found." description="Occupancy needs at least one active room." />
      )}
    </div>
  );
}

function CsvButton({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <Button variant="outline" size="sm" onClick={onClick} disabled={disabled} className="min-h-10">
      <Download className="size-4" aria-hidden />
      <span className="hidden sm:inline">{label}</span>
      <span className="sm:hidden">CSV</span>
    </Button>
  );
}

/** Confirmed money by day. One series, so no legend; the heading names it. Each bar has a text value on tap/hover. */
function DayBars({ days }: { days: { day: string; total: number }[] }) {
  const max = Math.max(...days.map((d) => d.total), 1);
  const W = 640;
  const H = 150;
  const PAD = 4;
  const slot = W / days.length;
  const bw = Math.max(3, Math.min(40, slot - 4));
  const label = (i: number) => i === 0 || i === days.length - 1 || days.length <= 8 || i === Math.floor(days.length / 2);
  return (
    <figure className="mt-5">
      <figcaption className="mb-2 flex items-baseline justify-between text-[14px] font-semibold">
        <span>Confirmed money by day</span>
        <span className="num text-[13px] font-normal text-muted-foreground">Highest {formatCedis(max)}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H + 30}`} className="h-auto w-full" role="img" aria-label="Confirmed money in by day">
        <line x1="0" x2={W} y1={H} y2={H} stroke="var(--border)" />
        {days.map((d, i) => {
          const h = d.total > 0 ? Math.max(3, (d.total / max) * (H - PAD - 8)) : 0;
          const x = i * slot + (slot - bw) / 2;
          return (
            <g key={d.day}>
              <title>{`${day(d.day)}: ${formatCedis(d.total)}`}</title>
              <rect x={i * slot} y="0" width={slot} height={H} fill="transparent" />
              {h > 0 && <rect x={x} y={H - h} width={bw} height={h} rx="3" fill="var(--primary)" />}
              {label(i) && (
                <text x={i * slot + slot / 2} y={H + 24} textAnchor="middle" fontSize="20" fill="var(--muted-foreground)">
                  {format(parseISO(d.day), days.length <= 8 ? "EEE d" : "d MMM")}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

function ReportsSkeleton(): ReactNode {
  return (
    <div className="grid gap-5" aria-hidden>
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="grid gap-3 rounded-2xl bg-card p-6 ring-1 ring-border">
          <Skeleton className="h-6 w-40" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
          </div>
        </div>
      ))}
    </div>
  );
}
