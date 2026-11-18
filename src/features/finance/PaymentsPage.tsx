import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { format, parseISO, subDays } from "date-fns";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronRight, Clock, CreditCard, Download, Search, SearchX, Smartphone, Wallet } from "lucide-react";
import { getPayments } from "@/lib/api/finance";
import { exportRows } from "./export";
import { PageTransition } from "@/components/motion/PageTransition";
import { TextSwap } from "@/components/motion/TextSwap";
import { Panel, StatCard } from "@/components/dashboard/Dashboard";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MethodTag, PaymentStatusPill } from "@/components/finance/Primitives";
import { cn, formatCedis } from "@/lib/utils";

export type PaymentRow = Awaited<ReturnType<typeof getPayments>>[number];

type PayFilter = "today" | "week" | "waiting" | "all";
const FILTERS: { id: PayFilter; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "week", label: "7 days" },
  { id: "waiting", label: "Waiting" },
  { id: "all", label: "All" },
];

const COLS = "lg:grid-cols-[1.6fr_0.8fr_1fr_1fr_1.3fr_110px]";
const PAGE = 50;
export const shortRef = (id: string) => id.substring(0, 8).toUpperCase();
const waiting = (p: PaymentRow) => p.status !== "Confirmed";

function matches(p: PaymentRow, f: PayFilter, todayKey: string, weekStart: string) {
  if (f === "today") return p.businessDate === todayKey;
  if (f === "week") return p.businessDate >= weekStart && p.businessDate <= todayKey;
  if (f === "waiting") return waiting(p);
  return true;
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

export function PaymentsPage() {
  const q = useQuery({ queryKey: ["payments"], queryFn: getPayments });
  return <PaymentsListView rows={q.data} loading={q.isPending} error={q.isError} retry={() => q.refetch()} />;
}

/** Payments list: the day's money at a glance, simple filters, one tap into a payment. Fed with data so it can be previewed. */
export function PaymentsListView({
  rows,
  loading,
  error,
  retry,
  today = new Date(),
  initialFilter = "today",
}: {
  rows: PaymentRow[] | undefined;
  loading: boolean;
  error: boolean;
  retry: () => void;
  today?: Date;
  initialFilter?: PayFilter;
}) {
  const [filter, setFilter] = useState<PayFilter>(initialFilter);
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const todayKey = format(today, "yyyy-MM-dd");
  const weekStart = format(subDays(today, 6), "yyyy-MM-dd");

  const stats = useMemo(() => {
    const all = rows ?? [];
    const todays = all.filter((p) => p.businessDate === todayKey && p.status === "Confirmed");
    const sum = (m?: string) => todays.filter((p) => !m || p.method === m).reduce((s, p) => s + p.amount, 0);
    const wait = all.filter(waiting);
    return {
      total: sum(),
      count: todays.length,
      card: sum("Card"),
      momo: sum("MoMo"),
      waitingCount: wait.length,
      waitingSum: wait.reduce((s, p) => s + p.amount, 0),
    };
  }, [rows, todayKey]);

  const counts = useMemo(() => {
    const c = {} as Record<PayFilter, number>;
    for (const f of FILTERS) c[f.id] = (rows ?? []).filter((p) => matches(p, f.id, todayKey, weekStart)).length;
    return c;
  }, [rows, todayKey, weekStart]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (rows ?? [])
      .filter(
        (p) =>
          matches(p, filter, todayKey, weekStart) &&
          (!needle ||
            `${p.guest} ${p.reference} ${p.receiptNo} ${p.unitName} ${p.guestPhone} ${shortRef(p.id)}`
              .toLowerCase()
              .includes(needle)),
      )
      .sort((a, b) => b.at.localeCompare(a.at));
  }, [rows, filter, q, todayKey, weekStart]);

  let body: ReactNode;
  if (error) body = <ErrorAlert message="Couldn't load the payments." onRetry={retry} />;
  else if (loading || !rows) body = <RowsSkeleton />;
  else if (rows.length === 0)
    body = <EmptyState icon={Wallet} title="No payments yet." description="Payments show here as soon as they are recorded." />;
  else if (shown.length === 0)
    body = (
      <EmptyState
        icon={SearchX}
        title={q.trim() ? `No payment matches "${q.trim()}".` : filter === "waiting" ? "Nothing is waiting to be confirmed." : "No payments in this list."}
        action={
          <Button
            variant="outline"
            onClick={() => {
              setQ("");
              setFilter("all");
            }}
          >
            Show all payments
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
          <span>Paid with</span>
          <span>Amount</span>
          <span>Status</span>
          <span className="text-right">Time</span>
        </div>
        <ul>
          {shown.slice(0, limit).map((p) => (
            <li key={p.id} className="border-t border-border first:border-t-0">
              <Link
                to="/finance/payments/$id"
                params={{ id: p.id }}
                className={cn(
                  "grid min-h-16 grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 px-4 py-4 text-[15px] transition-colors duration-150 hover:bg-hover active:bg-hover lg:gap-3 lg:px-5 lg:py-3.5",
                  COLS,
                )}
              >
                <span className="min-w-0">
                  <b className="block truncate text-[17px] font-semibold lg:text-[15px]">{p.guest}</b>
                  <span className="num block truncate text-[13px] text-muted-foreground">
                    {p.receiptNo ? `Receipt ${p.receiptNo}` : p.reference !== "N/A" ? p.reference : ""}
                  </span>
                </span>
                <b className="num justify-self-end text-[19px] font-bold lg:order-4 lg:justify-self-start lg:text-[15px]">
                  {formatCedis(p.amount)}
                </b>
                <span className="col-span-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14.5px] text-muted-foreground lg:contents lg:text-[15px] lg:text-foreground">
                  <span className="lg:order-2 lg:truncate">{p.unitName}</span>
                  <span aria-hidden className="lg:hidden">
                    ·
                  </span>
                  <span className="lg:order-3">
                    <MethodTag method={p.method} className="text-[14.5px] lg:text-[15px]" />
                  </span>
                </span>
                <span className="col-span-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 lg:contents">
                  <span className="lg:order-5">
                    <PaymentStatusPill status={p.status} />
                  </span>
                  <span className="flex items-center gap-1 text-[14px] text-muted-foreground lg:order-6 lg:justify-end">
                    <time className="num whitespace-nowrap">{format(parseISO(p.at), "d MMM · HH:mm")}</time>
                    <ChevronRight className="size-5 lg:hidden" aria-hidden />
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        {shown.length > limit && (
          <div className="border-t border-border p-3 text-center">
            <Button variant="ghost" onClick={() => setLimit((n) => n + PAGE)}>
              Show more ({shown.length - limit} left)
            </Button>
          </div>
        )}
      </div>
    );

  return (
    <PageTransition>
      <div className="grid gap-5 pb-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-[30px] leading-tight font-bold sm:text-[36px]">Payments</h1>
            <p className="mt-1 text-[16px] text-muted-foreground">
              {rows ? (
                <TextSwap>{`${rows.length} ${rows.length === 1 ? "payment" : "payments"} in all`}</TextSwap>
              ) : (
                "Every payment taken, and which ones still need confirming."
              )}
            </p>
          </div>
          {rows && shown.length > 0 && (
            <Button variant="outline" size="lg" onClick={() => exportRows("payments", shown)}>
              <Download aria-hidden /> Download list
            </Button>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">
          <StatCard
            icon={Wallet}
            tone="green"
            value={rows ? formatCedis(stats.total) : "…"}
            label="Taken today"
            note={rows ? `${stats.count} confirmed` : ""}
          />
          <StatCard
            icon={Clock}
            tone="purple"
            value={rows ? stats.waitingCount : "…"}
            label="Waiting to be confirmed"
            note={rows && stats.waitingCount > 0 ? `${formatCedis(stats.waitingSum)} not yet counted` : ""}
          />
          <StatCard icon={CreditCard} tone="gold" value={rows ? formatCedis(stats.card) : "…"} label="Card today" />
          <StatCard icon={Smartphone} tone="blue" value={rows ? formatCedis(stats.momo) : "…"} label="Mobile money today" />
        </div>

        <Panel title="Find a payment" icon={Search}>
          <div className="grid gap-4">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                inputMode="search"
                aria-label="Search by guest, reference or receipt"
                placeholder="Guest, reference or receipt"
                className="h-12 pl-12 text-[16px] md:text-[16px]"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setLimit(PAGE);
                }}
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
                    onClick={() => {
                      setFilter(f.id);
                      setLimit(PAGE);
                    }}
                    className={cn(
                      "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-4 text-[15px] font-semibold ring-1 transition-[background-color,box-shadow,transform] duration-150 ease-out active:scale-[0.97]",
                      on ? "bg-[#fbf0dc] text-[var(--ochre-ink)] ring-[var(--ochre)]" : "bg-card text-foreground ring-border hover:bg-hover",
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
