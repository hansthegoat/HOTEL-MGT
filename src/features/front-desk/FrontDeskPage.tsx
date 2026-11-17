import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { CalendarCheck2, LogOut, BedDouble } from "lucide-react";
import { toast } from "sonner";
import { PageTransition } from "@/components/motion/PageTransition";
import { PageHeader } from "@/components/shared/PageHeader";
import { Skeleton } from "@/components/shared/Skeleton";
import { StatusPill } from "@/components/shared/StatusPill";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { useNavigate } from '@tanstack/react-router';
import { Avatar } from "@/components/layout/UserMenu";
import { Button } from "@/components/ui/button";
import { springs } from "@/lib/motion";
import { cn, formatCurrency, formatShortDate } from "@/lib/utils";
import {
  getReservations,
  checkInReservation,
  checkoutReservation,
  BalanceReasonRequiredError,
  type BalanceReason,
} from "@/lib/api/reservations";
import { CheckoutBalanceDialog } from "./CheckoutBalanceDialog";
import { isToday, parseISO } from "date-fns";

type Tab = "arrivals" | "departures" | "inhouse";
type Filter = "all" | "pending" | "overdue";
const tabMeta: Record<Tab, { label: string; empty: string; icon: typeof BedDouble }> = {
  arrivals: { label: "Arrivals", empty: "No arrivals today", icon: CalendarCheck2 },
  departures: { label: "Departures", empty: "No departures today", icon: LogOut },
  inhouse: { label: "In-House", empty: "No guests in house", icon: BedDouble },
};

export function FrontDeskPage() {
  const q = useQuery({ queryKey: ["reservations"], queryFn: getReservations });
  const [tab, setTab] = useState<Tab>("arrivals");
  const [filter, setFilter] = useState<Filter>("all");
  
  // Real data filtering based on today's date
  const lists = useMemo(() => {
    const rs = q.data ?? [];
    return { 
      arrivals: rs.filter(r => isToday(parseISO(r.checkIn)) && r.status === "Confirmed"), 
      departures: rs.filter(r => isToday(parseISO(r.checkOut)) && r.status === "Checked In"), 
      inhouse: rs.filter(r => r.status === "Checked In") 
    };
  }, [q.data]);
  
  const base = lists[tab];
  const counts = {
    all: base.length,
    pending: base.filter((r) => r.status === "Pending Payment").length,
    overdue: base.filter((r) => r.status === "Checked In" && r.balance > 0).length,
  };
  const rows = filter === "all" ? base : filter === "pending" ? base.filter((r) => r.status === "Pending Payment") : base.filter((r) => r.status === "Checked In" && r.balance > 0);

  return (
    <PageTransition>
      <PageHeader title="Front Desk" subtitle="Today's movements and guests currently in house." />
      <div role="tablist" aria-label="Front desk lists" className="flex gap-6 border-b border-border">
        {(Object.keys(tabMeta) as Tab[]).map((t) => (
          <button
            key={t} role="tab" aria-selected={tab === t}
            onClick={() => { setTab(t); setFilter("all"); }}
            className={cn("relative -mb-px flex h-10 items-center gap-1.5 text-[14px] transition-colors", tab === t ? "text-foreground font-medium" : "text-muted-foreground hover:text-foreground")}
          >
            {tabMeta[t].label}
            <span className="num text-[12px] text-muted-foreground">{q.data ? lists[t].length : "–"}</span>
            {tab === t && <motion.span layoutId="fd-tab" transition={springs.snappy} className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" />}
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter">
        {([["all", "All"], ["pending", "Pending payment"], ["overdue", "Overdue"]] as const).map(([k, label]) => (
          <button
            key={k} onClick={() => setFilter(k)} aria-pressed={filter === k}
            className={cn(
              "relative flex h-8 items-center gap-2 rounded-full border px-3 text-[13px] transition-colors",
              filter === k ? "border-foreground/80 bg-foreground text-background" : "border-border bg-card text-muted-foreground hover:text-foreground hover:border-foreground/15",
            )}
          >
            {label}
            <span className={cn("num rounded-full px-1.5 text-[11px]", filter === k ? "bg-background/15" : "bg-hover")}>{q.data ? counts[k] : 0}</span>
          </button>
        ))}
      </div>
      {q.isError && <div className="mt-4"><ErrorAlert message="Reservations could not be loaded." onRetry={() => q.refetch()} /></div>}
      <div className="mt-4 overflow-hidden rounded-lg border border-border bg-card shadow-sm">
        <div className="max-h-[calc(100dvh-300px)] min-h-[200px] overflow-auto">
          <table className="w-full min-w-[760px] border-separate border-spacing-0 text-[13px]">
            <thead className="sticky top-0 z-10 bg-card">
              <tr className="text-left">
                {["Guest", "Unit", "Dates", "Status", "Balance", ""].map((h, i) => (
                  <th key={i} className={cn("label-caps h-10 border-b border-border px-4 font-medium", i === 4 && "text-right", i === 5 && "w-[132px]")}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!q.data
                ? Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i}>
                      <td className="h-[60px] border-b border-border px-4"><div className="flex items-center gap-3"><Skeleton className="size-8 rounded-full" /><div><Skeleton className="h-3.5 w-32 rounded-sm" /><Skeleton className="mt-1.5 h-3 w-24 rounded-sm" /></div></div></td>
                      <td className="border-b border-border px-4"><Skeleton className="h-3.5 w-24 rounded-sm" /></td>
                      <td className="border-b border-border px-4"><Skeleton className="h-3.5 w-28 rounded-sm" /></td>
                      <td className="border-b border-border px-4"><Skeleton className="h-[22px] w-24 rounded-full" /></td>
                      <td className="border-b border-border px-4"><Skeleton className="ml-auto h-3.5 w-20 rounded-sm" /></td>
                      <td className="border-b border-border px-4"><Skeleton className="ml-auto h-8 w-20" /></td>
                    </tr>
                  ))
                : rows.map((r) => <Row key={r.id} r={r} tab={tab} />)}
            </tbody>
          </table>
          {q.data && rows.length === 0 && (
            <EmptyState icon={tabMeta[tab].icon} title={filter === "all" ? tabMeta[tab].empty : "No reservations match this filter"} />
          )}
        </div>
      </div>
    </PageTransition>
  );
}

type Reservation = Awaited<ReturnType<typeof getReservations>>[number];

function Row({ r, tab }: { r: Reservation; tab: Tab }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  // Amount owed when the balance-reason dialog is open; null when closed
  const [owedPrompt, setOwedPrompt] = useState<number | null>(null);
  const m = useMutation({
    mutationFn: () => checkInReservation(r.id),
    onSuccess: () => { 
      toast.success(`${r.guest} checked in`, { description: r.unitName }); 
      qc.invalidateQueries(); 
    },
    onError: (err: Error) => toast.error("Check-in failed", { description: err.message }),
  });
  const checkoutMutation = useMutation({
    mutationFn: (balance?: { reason: BalanceReason; note?: string }) =>
      checkoutReservation(r.id, balance),
    onSuccess: (result) => {
      setOwedPrompt(null);
      const owed = result.outstanding_balance ?? 0;
      toast.success(`${r.guest} checked out`, {
        description:
          owed > 0
            ? `Outstanding balance ${formatCurrency(owed)}. Follow up in Finance.`
            : result.task_created
              ? "Housekeeping task generated."
              : "A checkout clean was already scheduled for this unit.",
      });
      qc.invalidateQueries();
    },
    onError: (err: Error) => {
      // Balance changed since the list loaded: ask for a reason with the server's amount
      if (err instanceof BalanceReasonRequiredError) return setOwedPrompt(err.owed);
      toast.error("Checkout failed", { description: err.message });
    },
  });
  const startCheckout = () => {
    if (r.balance > 0) setOwedPrompt(r.balance);
    else checkoutMutation.mutate(undefined);
  };
  const canCheckIn = tab === "arrivals" && r.status !== "Checked In";
  const td = "border-b border-border px-4 transition-colors group-hover:bg-hover/60";
  return (
    <tr className="group">
      <td className={cn(td, "h-[60px]")}>
        <div className="flex items-center gap-3">
          <Avatar name={r.guest} />
          <div><div className="font-medium text-[14px]">{r.guest}</div><div className="num text-[12px] text-muted-foreground">{r.guestPhone}</div></div>
        </div>
      </td>
      <td className={td}><div>{r.unitName}</div><div className="text-[12px] text-muted-foreground">{r.unitType}</div></td>
      <td className={cn(td, "num whitespace-nowrap")}>{formatShortDate(parseISO(r.checkIn))} <span className="text-muted-foreground">→</span> {formatShortDate(parseISO(r.checkOut))}</td>
      <td className={td}><StatusPill status={r.status} /></td>
      <td className={cn(td, "num text-right whitespace-nowrap", r.balance > 0 ? "text-danger" : "text-muted-foreground")}>{formatCurrency(r.balance)}</td>
      <td className={cn(td, "text-right")}>
        {canCheckIn ? (
          <Button size="sm" variant="ghost" disabled={m.isPending} onClick={() => m.mutate()}
            className="min-w-[112px] opacity-70 transition-opacity group-hover:opacity-100 group-hover:bg-card focus-visible:opacity-100 border border-transparent group-hover:border-border">
            {m.isPending ? "Checking in..." : "Check in"}
          </Button>
        ) : tab === "inhouse" ? (
          <Button size="sm" variant="default" disabled={checkoutMutation.isPending} onClick={startCheckout}
            className="min-w-[112px] opacity-70 transition-opacity group-hover:opacity-100 focus-visible:opacity-100">
            {checkoutMutation.isPending ? "Checking out..." : "Check out"}
          </Button>
        ) : (
          <Button size="sm" variant="ghost" className="min-w-[72px] opacity-70 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
            onClick={() => navigate({to:'/reservations/$id',params:{id:r.id}})}>
            View
          </Button>
        )}
        <CheckoutBalanceDialog
          open={owedPrompt !== null}
          guest={r.guest}
          owed={owedPrompt ?? 0}
          pending={checkoutMutation.isPending}
          onCancel={() => setOwedPrompt(null)}
          onConfirm={(reason, note) => checkoutMutation.mutate({ reason, note })}
        />
      </td>
    </tr>
  );
}