import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { addDays, differenceInCalendarDays, format, isSameDay, isWeekend, startOfDay, parseISO } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { PageTransition } from "@/components/motion/PageTransition";
import { Skeleton } from "@/components/shared/Skeleton";
import { StatusPill, statusBlockTone } from "@/components/shared/StatusPill";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Segments } from "@/components/operations/Primitives";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { Link } from '@tanstack/react-router';
import { useOnline, OFFLINE_REASON } from "@/hooks/use-online";
import { getReservations } from "@/lib/api/reservations";
import { CheckInDialog } from "@/features/guest-id/CheckInDialog";
import { getUnits } from "@/lib/api/operations";
import { useBreakpoint } from "@/hooks/use-breakpoint";
import { getStaff } from "@/lib/auth";
import { canVisitAny } from "@/lib/operations";
import { NoRoomsYet } from "@/features/rooms/NoRoomsYet";

const VIEWS = { week: { label: "Week", days: 15, col: 72 }, month: { label: "Month", days: 31, col: 48 } } as const;
type View = keyof typeof VIEWS;
type Booking = Awaited<ReturnType<typeof getReservations>>[number];
/** Phones: a narrow room column and narrower days, so about five days show before you scroll sideways. */
const PHONE_COL: Record<View, number> = { week: 52, month: 40 };
const DESK_LABEL_W = 180;
const PHONE_LABEL_W = 96;
const ROW_H = 52;
const SKELETON_BLOCKS: [number, number][][] = [[[0, 3], [4, 5]], [[1, 4], [7, 3]], [[0, 2], [3, 6]], [[2, 5]], [[0, 4], [6, 3]], [[1, 2], [5, 6]], [[0, 10]], [[2, 4], [8, 4]], [[0, 3], [5, 7]], [[0, 8]], [[1, 6], [9, 4]]];

export function CalendarPage() {
  const { data: unitsData, isLoading: loadingUnits, isError: unitsError, refetch: refetchUnits } = useQuery({ queryKey: ["units"], queryFn: getUnits });
  const { data: qData, isLoading: loadingRes, isError, refetch } = useQuery({ queryKey: ["reservations"], queryFn: getReservations });
  
  const today = startOfDay(new Date());
  const [start, setStart] = useState(today);
  const [view, setView] = useState<View>("week");
  const [selected, setSelected] = useState<Booking | null>(null);
  const phone = useBreakpoint() === "mobile";
  const [phoneView, setPhoneView] = useState<"agenda" | "grid">("agenda");
  const agenda = phone && phoneView === "agenda";
  const LABEL_W = phone ? PHONE_LABEL_W : DESK_LABEL_W;
  const n = VIEWS[view].days;
  const col = phone ? PHONE_COL[view] : VIEWS[view].col;
  const canAddRooms = canVisitAny(getStaff().roles, "/units/quick-add");
  const days = useMemo(() => Array.from({ length: n }, (_, i) => addDays(start, i)), [start, n]);
  const end = days[days.length - 1] ?? start;
  const step = agenda ? 1 : view === "week" ? 7 : 30;
  const gridW = LABEL_W + n * col;
  const todayIdx = differenceInCalendarDays(today, start);

  const units = unitsData || [];
  const agendaDay = format(start, "yyyy-MM-dd");
  // Cancelled bookings and no-shows are not coming, so the day list leaves them out
  const live = qData?.filter((r) => r.status !== "Cancelled" && r.status !== "No Show") ?? [];
  const agendaGroups = [
    { title: "Arrivals", empty: "No arrivals scheduled.", rows: live.filter((r) => r.checkIn === agendaDay) },
    { title: "Departures", empty: "No departures scheduled.", rows: live.filter((r) => r.checkOut === agendaDay) },
    { title: "Staying over", empty: "No guests staying over.", rows: live.filter((r) => r.checkIn < agendaDay && r.checkOut > agendaDay) },
  ];

  return (
    <PageTransition>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 md:mb-8">
        <div>
          <h1 className="font-display text-[26px] leading-tight font-bold tracking-[-0.02em] md:text-[36px] md:tracking-normal">Calendar</h1>
          <p className="num mt-1 text-[15px] text-muted-foreground md:text-[16px]">{agenda ? format(start, "EEEE, d MMM yyyy") : `${format(start, "d MMM")} – ${format(end, "d MMM yyyy")}`}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex">
            <Button variant="outline" size="icon" aria-label="Previous" className="rounded-r-none" onClick={() => setStart((s) => addDays(s, -step))}><ChevronLeft strokeWidth={1.5} /></Button>
            <Button variant="outline" size="icon" aria-label="Next" className="-ml-px rounded-l-none" onClick={() => setStart((s) => addDays(s, step))}><ChevronRight strokeWidth={1.5} /></Button>
          </div>
          <Button variant="outline" onClick={() => setStart(today)}>Today</Button>
          {phone ? (
            <Segments values={["Agenda", "Week", "Month"]} value={agenda ? "Agenda" : VIEWS[view].label} onChange={(label) => {
              setPhoneView(label === "Agenda" ? "agenda" : "grid");
              if (label !== "Agenda") setView(label === "Month" ? "month" : "week");
            }} />
          ) : (
            <Segments values={(Object.keys(VIEWS) as View[]).map((v) => VIEWS[v].label)} value={VIEWS[view].label}
              onChange={(label) => setView((Object.keys(VIEWS) as View[]).find((v) => VIEWS[v].label === label) ?? view)} />
          )}
        </div>
      </div>
      {isError && <div className="mb-4"><ErrorAlert message="Calendar could not be loaded." onRetry={() => refetch()} /></div>}
      {unitsError && <div className="mb-4"><ErrorAlert message="Rooms could not be loaded." onRetry={() => refetchUnits()} /></div>}
      {agenda ? (
        loadingRes ? <Skeleton className="h-32 w-full rounded-2xl" /> : qData && (
          <div className="grid gap-5">
            {agendaGroups.map(({ title, empty, rows }) => (
              <section key={title} className="rounded-2xl bg-card px-4 py-3">
                <h2 className="font-display text-[17px] font-bold">{title}</h2>
                {rows.length ? (
                  <ul className="mt-1 divide-y divide-border">
                    {rows.map((row) => (
                      <li key={row.id}>
                        <button type="button" onClick={() => setSelected(row)} className="flex min-h-12 w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-left">
                          <span className="min-w-0 break-words font-semibold">{row.guest}<span className="block text-sm font-normal text-muted-foreground">{row.unitName}</span></span>
                          <StatusPill status={row.status} />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-1 text-sm text-muted-foreground">{empty}</p>}
              </section>
            ))}
          </div>
        )
      ) : !loadingUnits && unitsData && units.length === 0 ? (
        <NoRoomsYet title="Add your rooms to see the calendar" canAdd={canAddRooms} />
      ) : (
      <div className="overflow-hidden rounded-lg border border-border bg-card shadow-sm max-md:rounded-2xl max-md:border-0 max-md:shadow-none">
        <div className="max-h-[calc(100dvh-240px)] overflow-auto">
          <div className="relative" style={{ width: gridW }}>
            {/* header */}
            <div className="sticky top-0 z-20 flex border-b border-border bg-card" style={{ height: 48 }}>
              <div className="sticky left-0 z-10 flex items-center border-r border-border bg-card px-3 label-caps md:px-4" style={{ width: LABEL_W }}>{phone ? "Room" : "Unit"}</div>
              {days.map((d) => {
                const isT = isSameDay(d, today);
                return (
                  <div key={d.toISOString()} className={cn("flex flex-col items-center justify-center border-r border-border last:border-r-0", isWeekend(d) && "bg-hover/40")} style={{ width: col }}>
                    <span className={cn("text-[11px] uppercase tracking-[0.06em]", isT ? "text-accent" : "text-muted-foreground")}>{format(d, view === "week" ? "EEE" : "EEEEE")}</span>
                    <span className={cn("num text-[13px]", isT ? "font-medium text-accent" : "")}>{format(d, "d")}</span>
                  </div>
                );
              })}
            </div>
            {/* rows */}
            {units.map((u) => (
              <div key={u.id} className="group relative flex border-b border-border last:border-b-0" style={{ height: ROW_H }}>
                <div className="sticky left-0 z-10 flex flex-col justify-center border-r border-border bg-card px-3 transition-colors group-hover:bg-hover md:px-4" style={{ width: LABEL_W }}>
                  <span className="line-clamp-2 text-[13px] leading-tight font-medium md:line-clamp-none md:leading-normal">{u.name}</span>
                  <span className="truncate text-[12px] text-muted-foreground max-md:hidden">{u.type}</span>
                </div>
                {days.map((d) => (
                  <div key={d.toISOString()} className={cn("border-r border-border/70 last:border-r-0 transition-colors group-hover:bg-hover/40", isWeekend(d) && "bg-hover/40")} style={{ width: col }} />
                ))}
                {u.status === 'maintenance' && <div className="absolute inset-y-2 right-0 z-[7] flex items-center rounded-md border border-danger/20 bg-danger/10 px-3 text-xs text-danger" style={{left:LABEL_W+2}}>Out of Service</div>}
                
                {qData
                  ? qData.filter((r) => r.unitId === u.id).map((r) => {
                      const s = differenceInCalendarDays(parseISO(r.checkIn), start);
                      const e = differenceInCalendarDays(parseISO(r.checkOut), start);
                      if (e <= 0 || s >= n) return null;
                      // blocks span from mid-day of check-in to mid-day of check-out
                      const left = LABEL_W + Math.max(s + 0.5, 0) * col + 2;
                      const right = LABEL_W + Math.min(e + 0.5, n) * col - 2;
                      const surname = r.guest.split(" ").slice(-1)[0];
                      return (
                        <button key={r.id} onClick={() => setSelected(r)}
                          className={cn("absolute top-2 bottom-2 flex items-center overflow-hidden rounded-md border px-2 text-left text-[12px] font-medium transition-shadow hover:shadow-sm hover:z-[5]", statusBlockTone[r.status as keyof typeof statusBlockTone])}
                          style={{ left, width: Math.max(right - left, 20) }}
                          aria-label={`${r.guest}, ${r.unitName}, ${formatDate(parseISO(r.checkIn))} to ${formatDate(parseISO(r.checkOut))}, ${r.status}`}>
                          <span className="truncate">{surname}</span>
                        </button>
                      );
                    })
                  : null}
                {!qData && !loadingUnits && (SKELETON_BLOCKS[units.indexOf(u) % SKELETON_BLOCKS.length] ?? []).map(([a, w], j) => (
                  <Skeleton key={j} className="absolute top-2 bottom-2 rounded-md" style={{ left: LABEL_W + (a + 0.5) * col + 2, width: w * col - 4 }} />
                ))}
              </div>
            ))}
            {/* today line */}
            {todayIdx >= 0 && todayIdx < n && (
              <div aria-hidden className="pointer-events-none absolute bottom-0 top-0 z-[6] w-px bg-accent" style={{ left: LABEL_W + (todayIdx + 0.5) * col }} />
            )}
          </div>
        </div>
      </div>
      )}
      <ReservationSheet r={selected} onClose={() => setSelected(null)} />
    </PageTransition>
  );
}

function ReservationSheet({ r, onClose }: { r: Booking | null; onClose: () => void }) {
  const online = useOnline();
  const [checkingIn, setCheckingIn] = useState(false);

  const nights = r ? differenceInCalendarDays(parseISO(r.checkOut), parseISO(r.checkIn)) : 0;

  return (
    <Sheet open={!!r} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full sm:max-w-[420px]">
        {r && (
          <div className="flex h-full flex-col">
            <SheetHeader>
              <span className="num text-[12px] text-muted-foreground">{r.id.substring(0, 8).toUpperCase()}</span>
              <SheetTitle className="font-display text-[26px] leading-tight font-bold">{r.guest}</SheetTitle>
              <SheetDescription>{r.unitName} · {r.unitType}</SheetDescription>
              <div><StatusPill status={r.status} /></div>
            </SheetHeader>
            <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5 border-t border-border pt-6 text-[13px]">
              {[
                ["Check-in", formatDate(parseISO(r.checkIn)), true],
                ["Check-out", formatDate(parseISO(r.checkOut)), true],
                ["Nights", String(nights), true],
                ["Guests", `2 adults`, false],
                ["Phone", r.guestPhone, true],
                ["Source", "Direct", false],
                ["Total", formatCurrency(r.balance), true],
                ["Balance", formatCurrency(r.balance), true],
              ].map(([k, v, mono]) => (
                <div key={k as string}>
                  <dt className="label-caps">{k}</dt>
                  <dd className={cn("mt-1", mono && "num", k === "Balance" && r.balance > 0 && "text-danger")}>{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-auto flex gap-2 border-t border-border pt-4">
              {r.status !== "Checked In" && r.status !== "Checked Out" && (
                <Button className="flex-1" disabled={!online} onClick={() => setCheckingIn(true)}>
                  {!online ? OFFLINE_REASON : "Check in"}
                </Button>
              )}
              <Button variant="ghost" onClick={onClose}>Close</Button>
            </div>
          </div>
        )}
      </SheetContent>
      {r && (
        <CheckInDialog
          open={checkingIn}
          r={r}
          onClose={() => {
            setCheckingIn(false);
            onClose();
          }}
        />
      )}
    </Sheet>
  );
}
