import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ResponsiveContainer, LineChart, Line, YAxis } from "recharts";
import { format, isToday, parseISO } from "date-fns";
import { motion } from "motion/react";
import { ChevronRight, CircleDollarSign, AlertTriangle, UserX, Sparkles, Wrench, CalendarCheck2 } from "lucide-react";
import { toast } from "sonner";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { friendlyError } from "@/lib/errors";
import { useOnline, OFFLINE_REASON } from "@/hooks/use-online";
import { PageTransition } from "@/components/motion/PageTransition";
import { Skeleton } from "@/components/shared/Skeleton";
import { StatusPill } from "@/components/shared/StatusPill";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Avatar } from "@/components/layout/UserMenu";
import { Button } from "@/components/ui/button";
import { staggerContainer, staggerItem } from "@/lib/motion";
import { cn, formatCurrency } from "@/lib/utils";
import { getReservations, checkInReservation } from "@/lib/api/reservations";
import { getUnits } from "@/lib/api/operations";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

const card = "rounded-lg border border-border bg-card shadow-sm";

function Kpi({ label, value, sub, chart }: { label: string; value: string; sub?: string; chart?: ReactNode }) {
  return (
    <div className={cn(card, "flex h-[120px] flex-col justify-between p-5")}>
      <span className="label-caps">{label}</span>
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="num text-[26px] leading-none tracking-[-0.02em]">{value}</div>
          <div className="mt-1.5 h-[18px] text-[12px] text-muted-foreground">{sub}</div>
        </div>
        {chart}
      </div>
    </div>
  );
}

function KpiSkeleton() {
  return (
    <div className={cn(card, "flex h-[120px] flex-col justify-between p-5")}>
      <Skeleton className="h-3 w-20 rounded-sm" />
      <div>
        <Skeleton className="h-[26px] w-28" />
        <Skeleton className="mt-1.5 h-[14px] w-24 rounded-sm" />
      </div>
    </div>
  );
}

const iconFor = { pending: CircleDollarSign, overdue: AlertTriangle, noshow: UserX, clean: Sparkles, maint: Wrench } as const;
const toneText = { warning: "text-warning", danger: "text-danger", info: "text-info" } as const;

export function OverviewPage() {
  // 1. Fetch Real Data
  const { data: reservations, isLoading: loadingRes } = useQuery({ queryKey: ["reservations"], queryFn: getReservations });
  const { data: units, isLoading: loadingUnits } = useQuery({ queryKey: ["units"], queryFn: getUnits });

  const isLoading = loadingRes || loadingUnits;

  // 2. Compute the Dashboard Metrics
  let d = null;
  if (reservations && units) {
    const todaysArrivals = reservations.filter(r => {
      const checkInDate = parseISO(r.checkIn);
      return isToday(checkInDate) && r.status === "Confirmed";
    });

    const todaysDepartures = reservations.filter(r => {
      const checkOutDate = parseISO(r.checkOut);
      return isToday(checkOutDate) && r.status === "Checked In";
    });

    const pendingPayment = todaysArrivals.filter(r => r.balance > 0).length;
    
    const occupiedUnits = units.filter(u => u.status === "occupied").length;
    const occupancy = Math.round((occupiedUnits / units.length) * 100) || 0;

    const revenueToday = reservations
      .filter(r => r.status === "Checked In")
      .reduce((sum, r) => sum + (r.balance || 0), 0);

    d = {
      occupancy,
      trend: [{ value: occupancy - 5 }, { value: occupancy - 2 }, { value: occupancy }],
      revenueToday,
      arrivals: todaysArrivals.length,
      pendingPayment,
      departures: todaysDepartures.length,
      arrivalList: todaysArrivals,
      attention: [
        { id: "pending", tone: "warning", label: "Pending payments", count: pendingPayment, to: "/front-desk" },
        { id: "clean", tone: "info", label: "Dirty rooms", count: units.filter(u => u.status === "dirty").length, to: "/housekeeping" },
        { id: "maint", tone: "danger", label: "Maintenance issues", count: units.filter(u => u.status === "maintenance").length, to: "/maintenance" },
      ]
    };
  }

  return (
    <PageTransition>
      <div className="mb-6 md:mb-8">
        <h1 className="font-serif text-[28px] leading-tight tracking-[-0.02em]">{greeting()}</h1>
        <p className="mt-1 text-[14px] text-muted-foreground">{format(new Date(), "EEEE, d MMMM yyyy")}</p>
      </div>
      
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {isLoading || !d ? (
          Array.from({ length: 4 }).map((_, i) => <KpiSkeleton key={i} />)
        ) : (
          <>
            <Kpi
              label="Occupancy"
              value={`${d.occupancy}%`}
              sub="Currently occupied"
              chart={
                <div className="h-10 w-24">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={d.trend}>
                      <YAxis hide domain={["dataMin - 10", "dataMax + 10"]} />
                      <Line type="monotone" dataKey="value" stroke="var(--accent)" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              }
            />
            <Kpi label="Revenue today" value={formatCurrency(d.revenueToday)} sub="In-house folios" />
            <Kpi label="Arrivals" value={String(d.arrivals)} sub={`${d.pendingPayment} pending payment`} />
            <Kpi label="Departures" value={String(d.departures)} sub="Checkout by 11:00" />
          </>
        )}
      </div>
      
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-[2fr_1fr]">
        <section className={card} aria-labelledby="arrivals-h">
          <header className="flex h-14 items-center justify-between border-b border-border px-5">
            <h2 id="arrivals-h" className="text-[14px] font-medium">Today's arrivals</h2>
            <Link to="/front-desk" className="text-[13px] text-muted-foreground hover:text-foreground">View all</Link>
          </header>
          {isLoading || !d ? (
            <ul>{Array.from({ length: 3 }).map((_, i) => (
              <li key={i} className="flex h-[60px] items-center gap-3 border-b border-border px-5 last:border-0">
                <Skeleton className="size-8 rounded-full" />
                <div className="flex-1"><Skeleton className="h-3.5 w-36 rounded-sm" /><Skeleton className="mt-1.5 h-3 w-24 rounded-sm" /></div>
                <Skeleton className="h-3.5 w-12 rounded-sm" />
                <Skeleton className="h-[22px] w-24 rounded-full" />
              </li>
            ))}</ul>
          ) : d.arrivalList.length === 0 ? (
            <EmptyState icon={CalendarCheck2} title="No arrivals today" />
          ) : (
            <motion.ul variants={staggerContainer} initial="initial" animate="animate">
              {d.arrivalList.map((r) => <ArrivalRow key={r.id} r={r} />)}
            </motion.ul>
          )}
        </section>
        
        <section className={cn(card, "self-start")} aria-labelledby="attn-h">
          <header className="flex h-14 items-center border-b border-border px-5">
            <h2 id="attn-h" className="text-[14px] font-medium">Attention required</h2>
          </header>
          {isLoading || !d ? (
            <ul className="p-2">{Array.from({ length: 3 }).map((_, i) => (
              <li key={i} className="flex h-11 items-center gap-3 px-3">
                <Skeleton className="size-[18px] rounded-sm" /><Skeleton className="h-3.5 flex-1 rounded-sm" /><Skeleton className="h-5 w-7 rounded-full" />
              </li>
            ))}</ul>
          ) : (
            <ul className="p-2">
              {d.attention.map((a) => {
                const Icon = iconFor[a.id as keyof typeof iconFor];
                return (
                  <li key={a.id}>
                    <Link to={a.to as "/"} className="group flex h-11 items-center gap-3 rounded-md px-3 text-[13px] transition-colors hover:bg-hover">
                      <Icon className={cn("size-[18px]", toneText[a.tone as keyof typeof toneText])} strokeWidth={1.5} />
                      <span className="flex-1">{a.label}</span>
                      <span className="num rounded-full bg-hover px-2 text-[12px] group-hover:bg-card">{a.count}</span>
                      <ChevronRight className="size-4 text-muted-foreground" strokeWidth={1.5} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </PageTransition>
  );
}

type Reservation = Awaited<ReturnType<typeof getReservations>>[number];

function ArrivalRow({ r }: { r: Reservation }) {
  const qc = useQueryClient();
  const online = useOnline();
  const once = useSingleFlight();
  const m = useMutation({
    mutationFn: () => checkInReservation(r.id),
    onSuccess: () => {
      toast.success(`${r.guest} checked in`, { description: r.unitName });
      qc.invalidateQueries({ queryKey: ["reservations"] });
      qc.invalidateQueries({ queryKey: ["units"] }); // Refresh occupancy
    },
    onError: (err: unknown) => toast.error("Check-in failed", { description: friendlyError(err) }),
  });
  const done = r.status === "Checked In";
  return (
    <motion.li variants={staggerItem} className="group flex h-[60px] items-center gap-3 border-b border-border px-5 transition-colors last:border-0 hover:bg-hover/60">
      <Avatar name={r.guest} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[14px] font-medium">{r.guest}</div>
        <div className="truncate text-[12px] text-muted-foreground">{r.unitName} · {r.unitType}</div>
      </div>
      <span className="num hidden text-[13px] text-muted-foreground sm:block">{r.arrivalTime}</span>
      <div className="relative flex w-[120px] justify-end">
        <StatusPill status={r.status} className={cn(!done && "transition-opacity group-hover:opacity-0 group-focus-within:opacity-0", m.isPending && "opacity-0")} />
        {!done && (
          <Button
            size="sm" variant="outline" disabled={m.isPending || !online} onClick={() => once((done) => m.mutate(undefined, { onSettled: done }))}
            className="absolute right-0 top-1/2 min-w-[112px] -translate-y-1/2 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 data-[pending=true]:opacity-100 max-md:static max-md:hidden"
            data-pending={m.isPending}
          >
            {!online ? OFFLINE_REASON : m.isPending ? "Checking in..." : "Check in"}
          </Button>
        )}
      </div>
    </motion.li>
  );
}