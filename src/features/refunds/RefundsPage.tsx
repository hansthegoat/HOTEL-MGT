import { useMemo, useState, type ReactNode } from "react";
import { format, parseISO } from "date-fns";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronRight, Clock, Undo2, Wallet } from "lucide-react";
import { getStaff } from "@/lib/auth";
import { getRefunds, refundError, refundsNotSwitchedOn, type RefundRow } from "@/lib/api/refunds";
import type { Role } from "@/lib/operations";
import { PageTransition } from "@/components/motion/PageTransition";
import { TextSwap } from "@/components/motion/TextSwap";
import { Panel, StatCard } from "@/components/dashboard/Dashboard";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { MethodTag } from "@/components/finance/Primitives";
import { cn, formatCedis } from "@/lib/utils";
import { GROUPS, KIND_WORDS, groupOf, type RefundGroup } from "./rules";
import { RefundDialog } from "./RefundDialog";
import { RefundStatusPill } from "./RefundStatusPill";

const COLS = "lg:grid-cols-[1.5fr_1fr_1fr_1.3fr_110px]";

function RowsSkeleton() {
  return (
    <div className="grid gap-3" aria-hidden>
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="grid gap-2 rounded-xl p-4 ring-1 ring-border">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
      ))}
    </div>
  );
}

export function RefundsPage() {
  const q = useQuery({ queryKey: ["refunds"], queryFn: getRefunds, retry: false });
  const me = getStaff();
  return (
    <RefundsView
      rows={q.data}
      loading={q.isPending}
      error={q.isError ? q.error : undefined}
      retry={() => q.refetch()}
      viewer={{ id: me.id, roles: me.roles }}
    />
  );
}

/** The refunds list, grouped by where each refund stands. Fed with data so it can be previewed. */
export function RefundsView({
  rows,
  loading,
  error,
  retry,
  viewer,
  initialGroup,
  initialOpen,
}: {
  rows: RefundRow[] | undefined;
  loading: boolean;
  error: unknown;
  retry: () => void;
  viewer: { id: string; roles: readonly Role[] };
  initialGroup?: RefundGroup;
  initialOpen?: { id: string; mode: "look" | "approve" };
}) {
  const counts = useMemo(() => {
    const c = { waiting: 0, approved: 0, sent: 0, done: 0, rejected: 0 } as Record<RefundGroup, number>;
    for (const r of rows ?? []) c[groupOf(r.status)] += 1;
    return c;
  }, [rows]);
  const firstBusy = (GROUPS.find((g) => counts[g.id] > 0 && g.id !== "done" && g.id !== "rejected")?.id ?? "waiting") as RefundGroup;
  const [group, setGroup] = useState<RefundGroup | undefined>(initialGroup);
  const active: RefundGroup = group ?? firstBusy;
  const [openId, setOpenId] = useState<string | null>(initialOpen?.id ?? null);

  const shown = useMemo(() => (rows ?? []).filter((r) => groupOf(r.status) === active), [rows, active]);
  const open = rows?.find((r) => r.id === openId) ?? null;
  const waitingSum = (rows ?? []).filter((r) => r.status === "requested").reduce((s, r) => s + r.amount, 0);
  const toSendSum = (rows ?? []).filter((r) => r.status === "approved" || r.status === "failed").reduce((s, r) => s + r.amount, 0);

  let body: ReactNode;
  if (error) {
    body = refundsNotSwitchedOn(error) ? (
      <EmptyState icon={Undo2} title="Refunds are not switched on yet." description="The owner needs to turn them on first. Nothing is lost: nothing has been refunded." />
    ) : (
      <ErrorAlert message={`Couldn't load the refunds. ${refundError(error)}`} onRetry={retry} />
    );
  } else if (loading || !rows) body = <RowsSkeleton />;
  else if (shown.length === 0) body = <EmptyState icon={Undo2} title={GROUPS.find((g) => g.id === active)!.empty} />;
  else
    body = (
      <div key={active} className="content-reveal overflow-hidden rounded-xl ring-1 ring-border">
        <div className={cn("hidden gap-3 bg-hover px-5 py-2.5 text-[13px] font-semibold text-muted-foreground lg:grid", COLS)}>
          <span>Guest</span>
          <span>Amount</span>
          <span>Paid with</span>
          <span>Asked for by</span>
          <span className="text-right">When</span>
        </div>
        <ul>
          {shown.map((r) => (
            <li key={r.id} className="border-t border-border first:border-t-0">
              <button
                type="button"
                onClick={() => setOpenId(r.id)}
                className={cn(
                  "grid min-h-16 w-full cursor-pointer grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 px-4 py-4 text-left text-[15px] transition-colors duration-150 hover:bg-hover active:bg-hover lg:gap-3 lg:px-5 lg:py-3.5",
                  COLS,
                )}
              >
                <span className="min-w-0">
                  <b className="block truncate text-[17px] font-semibold lg:text-[15px]">{r.guest}</b>
                  <span className="block truncate text-[13px] text-muted-foreground">
                    {r.unitName} · {KIND_WORDS[r.kind]}
                  </span>
                </span>
                <b className="num justify-self-end text-[19px] font-bold lg:justify-self-start lg:text-[15px]">{formatCedis(r.amount)}</b>
                <span className="col-span-2 flex flex-wrap items-center gap-x-2 gap-y-1 lg:contents">
                  <span className="lg:order-none">
                    <MethodTag method={r.paymentMethod} className="text-[14.5px] lg:text-[15px]" />
                  </span>
                  <span className="truncate text-[14.5px] text-muted-foreground lg:text-[15px] lg:text-foreground">{r.requestedByName}</span>
                </span>
                <span className="col-span-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 lg:col-span-1 lg:justify-end">
                  <span className="lg:hidden">
                    <RefundStatusPill status={r.status} />
                  </span>
                  <span className="flex items-center gap-1 text-[14px] text-muted-foreground">
                    <time className="num whitespace-nowrap">{format(parseISO(r.createdAt), "d MMM · HH:mm")}</time>
                    <ChevronRight className="size-5" aria-hidden />
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    );

  return (
    <PageTransition>
      <div className="grid gap-5 pb-10">
        <div>
          <h1 className="font-display text-[30px] leading-tight font-bold sm:text-[36px]">Refunds</h1>
          <p className="mt-1 text-[16px] text-muted-foreground">
            {rows ? <TextSwap>{`${counts.waiting} waiting for approval`}</TextSwap> : "Money going back to guests. A second person approves every refund."}
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard
            icon={Clock}
            tone="purple"
            value={rows ? counts.waiting : "…"}
            label="Waiting for approval"
            note={rows && counts.waiting > 0 ? `${formatCedis(waitingSum)} in all` : ""}
          />
          <StatCard
            icon={Wallet}
            tone="gold"
            value={rows ? counts.approved : "…"}
            label="Approved, to send"
            note={rows && counts.approved > 0 ? `${formatCedis(toSendSum)} to go back` : ""}
          />
        </div>

        <Panel title="All refunds" icon={Undo2}>
          <div className="grid gap-4">
            <div role="radiogroup" aria-label="Show" className="flex flex-wrap gap-2">
              {GROUPS.map((g) => {
                const on = active === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setGroup(g.id)}
                    className={cn(
                      "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-4 text-[15px] font-semibold ring-1 transition-[background-color,box-shadow,transform] duration-150 ease-out active:scale-[0.97]",
                      on ? "bg-[#fbf0dc] text-[var(--ochre-ink)] ring-[var(--ochre)]" : "bg-card text-foreground ring-border hover:bg-hover",
                    )}
                  >
                    {on && <Check className="size-4" strokeWidth={2.6} aria-hidden />}
                    {g.label}
                    {rows && <span className="num text-[13px] font-bold text-muted-foreground">{counts[g.id]}</span>}
                  </button>
                );
              })}
            </div>
            {body}
          </div>
        </Panel>
      </div>

      {open && <RefundDialog key={open.id} refund={open} viewer={viewer} onClose={() => setOpenId(null)} initialMode={initialOpen?.id === open.id ? initialOpen.mode : "look"} />}
    </PageTransition>
  );
}
