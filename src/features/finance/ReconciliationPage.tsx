import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { format } from "date-fns";
import { Lock, Upload, Download, ArrowUpRight } from "lucide-react";
import { toast } from "sonner";
import { getStaff } from "@/lib/auth";
import { businessDate, closeDay, reopenDay, reconcile, ownerFinance } from "@/lib/finance";
import { api } from "@/lib/mock-data";
import { useFinance, useFinanceAction } from "./use-finance";
import { exportRows } from "./export";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Section, Field, DataTable, ConfirmDialog } from "@/components/operations/Primitives";
import {
  AmountDisplay,
  CopyReference,
  PaymentStatusPill,
  FinanceSkeleton,
  FinanceEmpty,
  DisabledAction,
} from "@/components/finance/Primitives";
export function ReconciliationRow({
  payment,
  match,
  onOpen,
}: {
  payment: { id: string; at: string; reference: string; method: string; amount: number };
  match: { status: string; providerReference: string; providerAmount: number };
  onOpen: () => void;
}) {
  return (
    <tr className={match.status !== "Matched" ? "bg-warning/[0.04]" : ""}>
      <td className="num">{format(new Date(payment.at), "d MMM · HH:mm")}</td>
      <td>
        <CopyReference value={payment.reference} />
      </td>
      <td>{payment.method}</td>
      <td>
        <AmountDisplay amount={payment.amount} />
      </td>
      <td className="border-l border-border">
        <CopyReference value={match.providerReference} />
      </td>
      <td>
        <AmountDisplay amount={match.providerAmount} />
      </td>
      <td className="num">{format(new Date(payment.at), "HH:mm")}</td>
      <td>
        <Button variant="ghost" onClick={onOpen}>
          <PaymentStatusPill status={match.status} />
        </Button>
      </td>
    </tr>
  );
}
export function ReconciliationPage({ date = businessDate() }: { date?: string }) {
  const q = useFinance();
  const a = useFinanceAction();
  const nav = useNavigate();
  const role = getStaff().role;
  const [close, setClose] = useState(false);
  const [reopen, setReopen] = useState(false);
  const [selected, setSelected] = useState("");
  const [reason, setReason] = useState("");
  const s = q.data;
  const day = s?.days.find((d) => d.date === date);
  const payments = s?.payments.filter((p) => p.businessDate === date) ?? [];
  const matches = payments
    .map((p) => ({
      p,
      m: s?.matches.find((m) => m.paymentId === p.id) ?? {
        paymentId: p.id,
        status: "Missing in provider",
        providerReference: "—",
        providerAmount: 0,
      },
    }))
    .sort((a, b) => Number(a.m.status === "Matched") - Number(b.m.status === "Matched"));
  const unmatched = matches.filter((x) => x.m.status !== "Matched").length;
  const total = payments.filter((p) => p.status === "Confirmed").reduce((n, p) => n + p.amount, 0);
  const provider = matches
    .filter((x) => x.p.status === "Confirmed")
    .reduce((n, x) => n + x.m.providerAmount, 0);
  const variance = day?.variance ?? total - provider;
  const locked = day?.status === "Closed";
  const selectedPayment = payments.find((p) => p.id === selected);
  const selectedMatch = matches.find((x) => x.p.id === selected)?.m;
  const canClose = variance === 0 && unmatched === 0 && !a.busy;
  return (
    <>
      <PageHeader
        title="Reconciliation"
        subtitle={
          <select
            aria-label="Business date"
            value={date}
            className="num h-9 rounded-md border border-border bg-card px-2"
            onChange={(e) =>
              nav({ to: "/finance/reconciliation/$date", params: { date: e.target.value } })
            }
          >
            {s?.days.map((d) => (
              <option key={d.date} value={d.date}>
                {format(new Date(d.date + "T12:00"), "EEE, d MMM yyyy")} · {d.status}
              </option>
            ))}
          </select>
        }
        actions={
          <>
            <Button
              variant="ghost"
              onClick={() =>
                exportRows(
                  "reconciliation",
                  matches.map((x) => ({ ...x.p, ...x.m })),
                )
              }
            >
              <Download />
              Export
            </Button>
            {!locked && (
              <DisabledAction tip="Resolve all variances and unmatched transactions before closing">
                <Button disabled={!canClose} onClick={() => setClose(true)}>
                  Close business day
                </Button>
              </DisabledAction>
            )}
          </>
        }
      />
      {q.isError ? (
        <ErrorAlert message="Reconciliation could not be loaded." onRetry={() => q.refetch()} />
      ) : q.isPending ? (
        <FinanceSkeleton detail />
      ) : (
        <>
          {locked && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-hover p-4">
              <span className="flex items-center gap-2">
                <Lock className="size-4" />
                Business day closed at{" "}
                <time className="num">
                  {day?.closedAt ? format(new Date(day.closedAt), "HH:mm · d MMM yyyy") : "03:04"}
                </time>{" "}
                by {day?.actor}.
              </span>
              {ownerFinance(role) && (
                <Button variant="ghost" onClick={() => setReopen(true)}>
                  Reopen business day
                </Button>
              )}
            </div>
          )}
          {day?.reopenedAt && (
            <p className="mb-4 rounded-md bg-warning/10 p-4 text-warning">
              Reopened at{" "}
              <span className="num">{format(new Date(day.reopenedAt), "d MMM · HH:mm")}</span> by{" "}
              {day.actor} — Reason: {day.reason}
            </p>
          )}
          <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Total collected", total],
              ["Provider-reported", provider],
              ["Variance", variance],
              [
                "Matched",
                `${matches.length - unmatched} of ${matches.length} · ${unmatched} unmatched`,
              ],
            ].map(([k, v]) => (
              <div
                key={String(k)}
                className="flex h-[110px] flex-col justify-between rounded-lg border border-border bg-card p-5"
              >
                <p className="label-caps">{k}</p>
                <div
                  className={
                    k === "Variance"
                      ? variance
                        ? "text-danger"
                        : "text-success"
                      : k === "Matched" && unmatched
                        ? "text-warning"
                        : ""
                  }
                >
                  {typeof v === "number" ? (
                    <AmountDisplay amount={v} />
                  ) : (
                    <span className="num text-xs">{v}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
          <Section
            title="HMS recorded / Provider reported"
            action={
              <label className="cursor-pointer">
                <span className="inline-flex items-center gap-2 text-[13px]">
                  <Upload className="size-4" />
                  Import provider report
                </span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  disabled={locked}
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      toast.success("Mock report imported", {
                        description: `${matches.length - unmatched} matched · ${unmatched} require review. Import does not verify payments.`,
                      });
                      q.refetch();
                    }
                  }}
                />
              </label>
            }
          >
            {matches.length === 0 ? (
              <FinanceEmpty title="No transactions recorded for this date" />
            ) : (
              <DataTable
                headers={[
                  "HMS time",
                  "HMS reference",
                  "HMS method",
                  "HMS amount",
                  "Provider ID",
                  "Provider amount",
                  "Provider time",
                  "Match status",
                ]}
              >
                {matches.map(({ p, m }) => (
                  <ReconciliationRow
                    key={p.id}
                    payment={p}
                    match={m}
                    onOpen={() => {
                      setSelected(p.id);
                      setReason("");
                    }}
                  />
                ))}
              </DataTable>
            )}
          </Section>
          {!locked && (
            <div className="flex justify-end border-t border-border py-4">
              <DisabledAction tip="Resolve all variances and unmatched transactions before closing">
                <Button disabled={!canClose} onClick={() => setClose(true)}>
                  Close business day
                </Button>
              </DisabledAction>
            </div>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            <Link to="/finance/exceptions" className="text-accent">
              Review exceptions <ArrowUpRight className="inline size-3" />
            </Link>
          </p>
        </>
      )}
      <ConfirmDialog
        open={close}
        onClose={() => setClose(false)}
        title={`Close ${format(new Date(date + "T12:00"), "d MMM yyyy")}?`}
        description="After close, staff cannot post or edit transactions for this date. Reopening requires owner permission."
        confirmationPhrase="close business day"
        onConfirm={() =>
          a.run(
            () => closeDay(date, "close business day", role),
            "Business day closed · transactions reconciled",
          )
        }
      />
      <ConfirmDialog
        open={reopen}
        onClose={() => setReopen(false)}
        title="Reopen business day?"
        requireReason
        freeReason
        onConfirm={(reason) => a.run(() => reopenDay(date, reason, role), "Business day reopened")}
      />
      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected("")}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Transaction matching</SheetTitle>
            <SheetDescription>{selectedPayment?.reference}</SheetDescription>
          </SheetHeader>
          {selectedPayment && (
            <div className="mt-6 space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="label-caps">HMS</p>
                  <AmountDisplay amount={selectedPayment.amount} />
                  <CopyReference value={selectedPayment.reference} />
                </div>
                <div>
                  <p className="label-caps">Provider</p>
                  <AmountDisplay amount={selectedMatch?.providerAmount ?? 0} />
                  <CopyReference value={selectedMatch?.providerReference ?? "Missing"} />
                </div>
              </div>
              <PaymentStatusPill status={selectedMatch?.status ?? "Unmatched"} />
              <Field label="Resolution reason">
                <Textarea
                  aria-label="Resolution reason"
                  minLength={10}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </Field>
              {selectedPayment.amount > 500 && !ownerFinance(role) && (
                <p className="text-xs text-warning">Requires owner review above GHS 500.</p>
              )}
              {selectedPayment.status === "Pending Verification" ? (
                <>
                  <p className="text-xs text-info">
                    Pending payments can only post after provider verification.
                  </p>
                  <Button
                    disabled={locked || a.busy}
                    onClick={() =>
                      a.run(
                        () => api.finance.recheck(selected, role),
                        "Checking provider…",
                        () => setSelected(""),
                      )
                    }
                  >
                    Recheck provider
                  </Button>
                </>
              ) : (
                <Button
                  disabled={
                    locked ||
                    reason.trim().length < 10 ||
                    a.busy ||
                    (selectedPayment.amount > 500 && !ownerFinance(role))
                  }
                  onClick={() =>
                    a.run(
                      () => reconcile(selected, "Mark matched", reason, role),
                      "Transaction matched",
                      () => setSelected(""),
                    )
                  }
                >
                  Mark matched
                </Button>
              )}
              <Button
                variant="ghost"
                disabled={locked || reason.trim().length < 10 || a.busy}
                onClick={() =>
                  a.run(
                    () => reconcile(selected, "Investigate", reason, role),
                    "Investigation recorded · owner review requested",
                    () => setSelected(""),
                  )
                }
              >
                Investigate
              </Button>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
