import { useId, useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, CircleCheck, Landmark, RefreshCw, TriangleAlert } from "lucide-react";
import { PageTransition } from "@/components/motion/PageTransition";
import { Panel } from "@/components/dashboard/Dashboard";
import { PageHeader } from "@/components/shared/PageHeader";
import { timeAgo } from "@/features/attention/time-words";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { friendlyError } from "@/lib/errors";
import { cn, formatCedis } from "@/lib/utils";
import { getReconciliation, reconNotSwitchedOn, runPaystackSync, type ReconData } from "@/lib/api/reconciliation";
import {
  ITEM_WORD,
  UNSETTLED_DAYS,
  fromPesewas,
  payoutHeadline,
  payoutStatus,
  reconcile,
  type MatchedItem,
  type PayoutCheck,
  type PayoutStatus,
  type ReconProblem,
} from "./match";

const GOOD = "bg-[#e3f4ec] text-[var(--verd)]";
const BAD = "bg-[#fbe6e6] text-[var(--danger)]";
const money = (p: number) => formatCedis(fromPesewas(p));
const day = (iso: string | null) => (iso ? format(parseISO(iso), "EEE d MMM") : "—");

export function ReconciliationPage() {
  const q = useQuery({ queryKey: ["reconciliation"], queryFn: () => getReconciliation(), retry: false, staleTime: 30_000 });
  const qc = useQueryClient();
  const sync = useMutation({
    mutationFn: runPaystackSync,
    retry: 0,
    onSuccess: (r) => {
      toast.success(r.settlements === 0 ? "Checked. Paystack has no payouts in the last few weeks." : `Checked ${r.settlements} payouts with Paystack.`);
      void qc.invalidateQueries({ queryKey: ["reconciliation"] });
      void qc.invalidateQueries({ queryKey: ["attention"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : friendlyError(e)),
  });
  return (
    <ReconciliationView
      data={q.data}
      loading={q.isPending}
      error={q.isError ? q.error : undefined}
      retry={() => q.refetch()}
      checking={sync.isPending}
      onCheck={() => sync.mutate()}
    />
  );
}

export function ReconciliationView({
  data,
  loading,
  error,
  retry,
  checking,
  onCheck,
}: {
  data: ReconData | undefined;
  loading: boolean;
  error: unknown;
  retry: () => void;
  checking: boolean;
  onCheck: () => void;
}) {
  const result = useMemo(() => (data ? reconcile(data) : undefined), [data]);
  const [open, setOpen] = useState<string | null>(null);

  let body: ReactNode;
  if (error) {
    body = reconNotSwitchedOn(error) ? (
      <EmptyState
        icon={Landmark}
        title="Payout checking is not switched on yet."
        description="The owner needs to apply the latest database changes. Payments are still recorded as usual."
      />
    ) : (
      <ErrorAlert message={`Couldn't load the payouts. ${friendlyError(error)}`} onRetry={retry} />
    );
  } else if (loading || !data || !result) {
    body = (
      <div className="grid gap-3" aria-hidden>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-20 w-full rounded-xl" />
        ))}
      </div>
    );
  } else {
    const status = payoutStatus(result, !!data.lastGoodRun);
    const n = (count: number, one: string, many: string) => (count > 0 ? `${count} ${count === 1 ? one : many}` : "");
    const what = [n(result.payouts.length, "payout", "payouts"), n(result.bankTransfers.length, "bank transfer", "bank transfers")]
      .filter(Boolean)
      .join(", ");
    body = (
      <div className="content-reveal grid gap-5">
        <Summary status={status} />

        {result.loose.length > 0 && (
          <Panel title="Not in a payout">
            <p className="mb-3 text-[15px] text-muted-foreground">
              Paystack took these but the app does not have them right, or the app has them but no payout does after {UNSETTLED_DAYS} days.
            </p>
            <ProblemList problems={result.loose} />
          </Panel>
        )}

        <SeeTheList defaultOpen={status.tone === "bad"} what={what}>
        <Panel title="Payouts to your bank">
          {result.payouts.length === 0 ? (
            <p className="text-[15px] text-muted-foreground">
              {data.lastGoodRun ? "Paystack has sent no payouts in the last five weeks." : "Not checked with Paystack yet. Tap Check now."}
            </p>
          ) : (
            <ul className="grid gap-2.5">
              {result.payouts.map((p) => (
                <PayoutRow key={p.settlement.id} p={p} open={open === p.settlement.id} onToggle={() => setOpen(open === p.settlement.id ? null : p.settlement.id)} />
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Bank transfers">
          <p className="mb-3 text-[15px] text-muted-foreground">
            Company bank transfers do not go through Paystack. Each one is checked against the bank statement and confirmed by a second person.
          </p>
          {result.bankTransfers.length === 0 ? (
            <p className="text-[15px] text-muted-foreground">No bank transfers in the last five weeks.</p>
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-xl ring-1 ring-border">
              {result.bankTransfers.map((b) => (
                <li key={b.id}>
                  <Link
                    to="/finance/payments/$id"
                    params={{ id: b.id }}
                    className="flex min-h-14 items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-hover active:bg-hover"
                  >
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[16px] font-semibold">{b.guest}</b>
                      <span className="block text-[13px] text-muted-foreground">
                        {day(b.createdAt)}
                        {b.receiptNo ? ` · receipt ${b.receiptNo}` : ""}
                      </span>
                    </span>
                    <span className="text-right">
                      <b className="num block text-[16px] font-bold">{formatCedis(b.amount)}</b>
                      <span className={cn("text-[13px] font-semibold", b.status === "confirmed" ? "text-[var(--verd)]" : "text-[var(--ochre-ink)]")}>
                        {b.status === "confirmed" ? "Confirmed" : b.status === "pending" ? "Waiting for a second person" : b.status}
                      </span>
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        </SeeTheList>
      </div>
    );
  }

  const last = data?.lastRun;
  return (
    <PageTransition>
      <PageHeader
        title="Did the money arrive?"
        subtitle={
          <>
            <p>Paystack payouts: each one must match the payments in the app.</p>
            {last && (
              <p className="mt-1 text-[14px]">
                Last checked {timeAgo(new Date(last.finishedAt ?? last.startedAt), new Date())}
                {last.source === "schedule" ? " (daily check)" : ""}
                {last.ok === false ? ". That check did not finish." : last.ok === null ? ". Still checking." : "."}
              </p>
            )}
          </>
        }
        actions={
          !reconNotSwitchedOn(error) && (
            <Button size="lg" onClick={onCheck} disabled={checking}>
              <RefreshCw className={cn(checking && "animate-spin")} aria-hidden />
              {checking ? "Checking with Paystack…" : "Check now"}
            </Button>
          )
        }
      />
      <div className="grid gap-5 pb-10">{body}</div>
    </PageTransition>
  );
}

function Summary({ status }: { status: PayoutStatus }) {
  const Icon = status.tone === "good" ? CircleCheck : status.tone === "bad" ? TriangleAlert : Landmark;
  return (
    <div
      className={cn("flex items-center gap-3 rounded-2xl p-4 shadow-sm ring-1 ring-border sm:p-5", status.tone === "bad" ? "bg-[#fdf3f3]" : "bg-card")}
      role="status"
    >
      <span
        className={cn(
          "grid size-11 shrink-0 place-items-center rounded-xl",
          status.tone === "good" ? GOOD : status.tone === "bad" ? BAD : "bg-hover text-muted-foreground",
        )}
      >
        <Icon className="size-6" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="font-display text-[19px] leading-snug font-bold">{status.sentence}</p>
        {status.next && <p className="mt-0.5 text-[15px] text-muted-foreground">{status.next}</p>}
      </div>
    </div>
  );
}

/** The payout and bank-transfer lists, folded away unless something needs a look. */
function SeeTheList({ defaultOpen, what, children }: { defaultOpen: boolean; what: string; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className="grid gap-5">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-2xl bg-card px-4 py-3 text-left shadow-sm ring-1 ring-border transition-colors duration-150 hover:bg-hover active:bg-hover sm:px-5"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold">{open ? "Hide the list" : "See the list"}</span>
          {what && <span className="block text-[14px] text-muted-foreground">{what}</span>}
        </span>
        <ChevronDown className={cn("size-5 shrink-0 text-muted-foreground transition-transform duration-150", open && "rotate-180")} aria-hidden />
      </button>
      <div id={id} hidden={!open} className="grid gap-5">
        {open && children}
      </div>
    </div>
  );
}

function ProblemList({ problems }: { problems: ReconProblem[] }) {
  return (
    <ul className="grid gap-2">
      {problems.map((p) => (
        <li key={p.id} className="flex gap-3 rounded-xl bg-[#fdf3f3] p-3 ring-1 ring-border">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] leading-snug font-semibold">{p.sentence}</p>
            {p.reservationId && (
              <Link to="/reservations/$id" params={{ id: p.reservationId }} className="mt-1 inline-flex h-10 items-center gap-1 text-[14px] font-semibold text-[var(--guest)]">
                Open booking <ChevronRight className="size-4" aria-hidden />
              </Link>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function PayoutRow({ p, open, onToggle }: { p: PayoutCheck; open: boolean; onToggle: () => void }) {
  const s = p.settlement;
  const n = p.problems.length;
  const status = s.status.toLowerCase();
  const gross = p.items.reduce((t, m) => t + m.item.amount, 0);
  const fees = p.items.reduce((t, m) => t + (m.item.fees ?? 0), 0);
  return (
    <li className="overflow-hidden rounded-xl ring-1 ring-border">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="grid min-h-16 w-full cursor-pointer grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3.5 text-left transition-colors duration-150 hover:bg-hover active:bg-hover"
      >
        <span className="min-w-0">
          <b className="block text-[17px] font-semibold">{day(s.settlementDate)}</b>
          <span className="block text-[13px] text-muted-foreground">
            {status === "success" ? "Paid to your bank" : status === "failed" ? "Payout failed" : "On its way"} · {p.items.length}{" "}
            {p.items.length === 1 ? "payment" : "payments"}
          </span>
        </span>
        <span className="flex items-center gap-3">
          <span className="text-right">
            <b className="num block text-[19px] font-bold">{money(p.paid)}</b>
            {n === 0 ? (
              <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--verd)]">
                <CircleCheck className="size-4" aria-hidden /> All match
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[13px] font-bold text-danger">
                <TriangleAlert className="size-4" aria-hidden /> {n} {n === 1 ? "problem" : "problems"}
              </span>
            )}
          </span>
          <ChevronDown className={cn("size-5 text-muted-foreground transition-transform duration-150", open && "rotate-180")} aria-hidden />
        </span>
      </button>
      {open && (
        <div className="content-reveal grid gap-4 border-t border-border bg-card px-4 py-4">
          <p className="text-[16px] font-semibold">{payoutHeadline(p)}</p>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Fact label="Guests paid" value={money(s.totalProcessed ?? gross)} />
            <Fact label="Paystack fees" value={money(s.totalFees ?? fees)} />
            <Fact label="Taken off" value={money(s.deductions ?? 0)} />
            <Fact label="Reached your bank" value={money(p.paid)} strong />
          </dl>
          {n > 0 && <ProblemList problems={p.problems} />}
          <ul className="divide-y divide-border overflow-hidden rounded-xl ring-1 ring-border">
            {p.items.map((m) => (
              <ItemRow key={m.item.paystackId} m={m} />
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

function Fact({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-lg bg-hover px-3 py-2">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className={cn("num text-[16px]", strong ? "font-bold" : "font-semibold")}>{value}</dd>
    </div>
  );
}

function ItemRow({ m }: { m: MatchedItem }) {
  const ok = m.state === "ok";
  const inner = (
    <>
      <span className="min-w-0 flex-1">
        <b className="block truncate text-[15px] font-semibold">{m.payment?.guest ?? m.item.reference}</b>
        <span className="block truncate text-[13px] text-muted-foreground">
          {m.item.paidAt ? format(parseISO(m.item.paidAt), "d MMM · HH:mm") : ""} · fee {money(m.item.fees ?? 0)}
        </span>
      </span>
      <span className="text-right">
        <b className="num block text-[15px] font-bold">{money(m.item.amount)}</b>
        <span className={cn("inline-flex items-center gap-1 text-[13px] font-semibold", ok ? "text-[var(--verd)]" : "text-danger")}>
          {ok ? <CircleCheck className="size-3.5" aria-hidden /> : <TriangleAlert className="size-3.5" aria-hidden />}
          {ITEM_WORD[m.state]}
        </span>
      </span>
    </>
  );
  const cls = "flex min-h-14 items-center gap-3 px-3.5 py-2.5";
  return (
    <li>
      {m.payment ? (
        <Link to="/finance/payments/$id" params={{ id: m.payment.id }} className={cn(cls, "transition-colors duration-150 hover:bg-hover active:bg-hover")}>
          {inner}
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </Link>
      ) : (
        <div className={cls}>{inner}</div>
      )}
    </li>
  );
}
