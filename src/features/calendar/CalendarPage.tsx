import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { addDays, differenceInCalendarDays, format, isSameDay, isWeekend, startOfDay, parseISO } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { PageTransition } from "@/components/motion/PageTransition";
import { Skeleton } from "@/components/shared/Skeleton";
import { StatusPill, statusBlockTone } from "@/components/shared/StatusPill";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { springs } from "@/lib/motion";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { Link } from '@tanstack/react-router';
import { useSingleFlight } from "@/hooks/use-single-flight";
import { friendlyError } from "@/lib/errors";
import { useOnline, OFFLINE_REASON } from "@/hooks/use-online";
import { getReservations, checkInReservation } from "@/lib/api/reservations";
import { getUnits } from "@/lib/api/operations";

const VIEWS = { week: { label: "Week", days: 15, col: 72 }, month: { label: "Month", days: 31, col: 48 } } as const;
type View = keyof typeof VIEWS;
const LABEL_W = 180;
const ROW_H = 52;
const SKELETON_BLOCKS: [number, number][][] = [[[0, 3], [4, 5]], [[1, 4], [7, 3]], [[0, 2], [3, 6]], [[2, 5]], [[0, 4], [6, 3]], [[1, 2], [5, 6]], [[0, 10]], [[2, 4], [8, 4]], [[0, 3], [5, 7]], [[0, 8]], [[1, 6], [9, 4]]];

export function CalendarPage() {
  const { data: unitsData, isLoading: loadingUnits } = useQuery({ queryKey: ["units"], queryFn: getUnits });
  const { data: qData, isLoading: loadingRes, isError, refetch } = useQuery({ queryKey: ["reservations"], queryFn: getReservations });
  
  const today = startOfDay(new Date());
  const [start, setStart] = useState(today);
  const [view, setView] = useState<View>("week");
  const [selected, setSelected] = useState<any | null>(null);
  const { days: n, col } = VIEWS[view];
  const days = useMemo(() => Array.from({ length: n }, (_, i) => addDays(start, i)), [start, n]);
  const end = days[days.length - 1] ?? start;
  const step = view === "week" ? 7 : 30;
  const gridW = LABEL_W + n * col;
  const todayIdx = differenceInCalendarDays(today, start);

  const units = unitsData || [];

  return (
    <PageTransition>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 md:mb-8">
        <div>
          <h1 className="font-serif text-[28px] leading-tight tracking-[-0.02em] md:text-[32px]">Calendar</h1>
          <p className="num mt-1 text-[14px] text-muted-foreground">{format(start, "d MMM")} – {format(end, "d MMM yyyy")}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex">
            <Button variant="outline" size="icon" aria-label="Previous" className="rounded-r-none" onClick={() => setStart((s) => addDays(s, -step))}><ChevronLeft strokeWidth={1.5} /></Button>
            <Button variant="outline" size="icon" aria-label="Next" className="-ml-px rounded-l-none" onClick={() => setStart((s) => addDays(s, step))}><ChevronRight strokeWidth={1.5} /></Button>
          </div>
          <Button variant="outline" onClick={() => setStart(today)}>Today</Button>
          <div role="tablist" aria-label="View" className="flex h-9 rounded-md border border-border bg-card p-0.5 shadow-sm">
            {(Object.keys(VIEWS) as View[]).map((v) => (
              <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}
                className={cn("relative h-full rounded-[5px] px-3 text-[13px] transition-colors", view === v ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
                {view === v && <motion.span layoutId="cal-view" transition={springs.snappy} className="absolute inset-0 rounded-[5px] bg-hover" />}
                <span className="relative">{VIEWS[v].label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      {isError && <div className="mb-4"><ErrorAlert message="Calendar could not be loaded." onRetry={() => refetch()} /></div>}
      <div className="overflow-hidden rounded-lg border border-border bg-card shadow-sm">
        <div className="max-h-[calc(100dvh-240px)] overflow-auto">
          <div className="relative" style={{ width: gridW }}>
            {/* header */}
            <div className="sticky top-0 z-20 flex border-b border-border bg-card" style={{ height: 48 }}>
              <div className="sticky left-0 z-10 flex items-center border-r border-border bg-card px-4 label-caps" style={{ width: LABEL_W }}>Unit</div>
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
                <div className="sticky left-0 z-10 flex flex-col justify-center border-r border-border bg-card px-4 transition-colors group-hover:bg-hover" style={{ width: LABEL_W }}>
                  <span className="text-[13px] font-medium">{u.name}</span>
                  <span className="text-[12px] text-muted-foreground">{u.type}</span>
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
      <ReservationSheet r={selected} onClose={() => setSelected(null)} />
    </PageTransition>
  );
}

function ReservationSheet({ r, onClose }: { r: any | null; onClose: () => void }) {
  const qc = useQueryClient();
  const online = useOnline();
  const once = useSingleFlight();
  const m = useMutation({
    mutationFn: () => checkInReservation(r.id),
    onSuccess: () => {
      toast.success(`${r.guest} checked in`);
      qc.invalidateQueries({ queryKey: ["reservations"] });
      qc.invalidateQueries({ queryKey: ["units"] });
      onClose();
    },
    onError: (err: unknown) => toast.error("Check-in failed", { description: friendlyError(err) }),
  });

  const nights = r ? differenceInCalendarDays(parseISO(r.checkOut), parseISO(r.checkIn)) : 0;

  return (
    <Sheet open={!!r} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full sm:max-w-[420px]">
        {r && (
          <div className="flex h-full flex-col">
            <SheetHeader>
              <span className="num text-[12px] text-muted-foreground">{r.id.substring(0, 8).toUpperCase()}</span>
              <SheetTitle className="font-serif text-[28px] font-normal tracking-[-0.02em]">{r.guest}</SheetTitle>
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
                <Button className="flex-1" disabled={m.isPending || !online} onClick={() => once((done) => m.mutate(undefined, { onSettled: done }))}>
                  {!online ? OFFLINE_REASON : m.isPending ? "Checking in..." : "Check in"}
                </Button>
              )}
              {r.balance > 0 && (
                <Button variant="outline" className="flex-1" asChild><Link to="/finance/payment-requests/new" search={{reservation:r.id}}>Payment request</Link></Button>
              )}
              <Button variant="ghost" onClick={onClose}>Close</Button>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}