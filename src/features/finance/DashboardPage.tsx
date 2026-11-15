import { Link } from "@tanstack/react-router";
import { AlertTriangle, ArrowUpRight, Download, Circle } from "lucide-react";
import { format, subDays } from "date-fns";
import { useFinance } from "./use-finance";
import { businessDate } from "@/lib/finance";
import { formatCurrency, formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { Section, DataTable } from "@/components/operations/Primitives";
import {
  AmountDisplay,
  PaymentStatusPill,
  FinanceEmpty,
  FinanceSkeleton,
} from "@/components/finance/Primitives";
import { exportRows } from "./export";
export function DashboardPage() {
  const q = useFinance();
  const s = q.data;
  const date = businessDate();
  const day = s?.days.find((d) => d.date === date);
  const payments = s?.payments.filter((p) => p.businessDate === date) ?? [];
  const collected = payments
    .filter((p) => p.status === "Confirmed")
    .reduce((n, p) => n + p.amount, 0);
  const yesterday =
    s?.payments
      .filter(
        (p) =>
          p.businessDate === format(subDays(new Date(), 1), "yyyy-MM-dd") &&
          p.status === "Confirmed",
      )
      .reduce((n, p) => n + p.amount, 0) ?? 0;
  const outstanding = Object.values(s?.folios ?? {}).filter((f) => f.balance > 0);
  const exceptions = s?.exceptions.filter((e) => e.status !== "Resolved") ?? [];
  const pending = payments.filter((p) => p.status === "Pending Verification");
  const matched = payments.filter(
    (p) => s?.matches.find((m) => m.paymentId === p.id)?.status === "Matched",
  );
  const refunds =
    s?.refunds.filter(
      (r) => r.status === "Completed" && format(new Date(r.at), "yyyy-MM-dd") === date,
    ) ?? [];
  return (
    <>
      <PageHeader
        title="Finance"
        subtitle={
          <span className="inline-flex items-center gap-2">
            <span className="num">{formatDate(new Date())}</span> · Business day{" "}
            {day?.status.toLowerCase() ?? "open"}
            <Circle
              className={
                day?.status === "Closed"
                  ? "size-2 fill-muted-foreground text-muted-foreground"
                  : "size-2 fill-success text-success"
              }
            />
          </span>
        }
        actions={
          <>
            <Button variant="ghost" onClick={() => exportRows("finance", payments)}>
              <Download />
              Export
            </Button>
            <Button variant="ghost" asChild>
              <Link to="/finance/reconciliation">
                Reconciliation
                <ArrowUpRight />
              </Link>
            </Button>
          </>
        }
      />
      {q.isError ? (
        <ErrorAlert message="Finance could not be loaded." onRetry={() => q.refetch()} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {!s
              ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[120px]" />)
              : (
                  [
                    [
                      "Collected today",
                      formatCurrency(collected),
                      yesterday
                        ? `${Math.round(((collected - yesterday) / yesterday) * 100)}% vs yesterday`
                        : "No collections yesterday",
                      "/finance/payments",
                    ],
                    [
                      "Outstanding",
                      formatCurrency(outstanding.reduce((n, f) => n + f.balance, 0)),
                      `${outstanding.length} reservations`,
                      "/finance/outstanding",
                    ],
                    [
                      "Pending verification",
                      String(pending.length),
                      formatCurrency(pending.reduce((n, p) => n + p.amount, 0)),
                      "/finance/exceptions",
                    ],
                    [
                      "Refunds today",
                      formatCurrency(refunds.reduce((n, r) => n + r.amount, 0)),
                      `${refunds.length} refunds`,
                      "/finance/refunds",
                    ],
                  ] as const
                ).map(([title, value, sub, url]) => (
                  <Link
                    to={url}
                    key={title}
                    className="flex h-[120px] flex-col justify-between rounded-lg border border-border bg-card p-5 shadow-sm hover:border-accent/30"
                  >
                    <span className="label-caps">{title}</span>
                    <div>
                      <div
                        className={`num text-[24px] ${title === "Pending verification" ? "text-warning" : ""}`}
                      >
                        {value}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
                    </div>
                  </Link>
                ))}
          </div>
          {exceptions.length > 0 && (
            <div className="mt-5 flex items-center justify-between gap-3 rounded-md border border-warning/20 bg-warning/10 px-4 py-3 text-warning">
              <span className="flex items-center gap-2">
                <AlertTriangle className="size-4" />
                <span className="num">{exceptions.length}</span> payment exception requires review
              </span>
              <Button variant="ghost" asChild>
                <Link to="/finance/exceptions">
                  Review
                  <ArrowUpRight />
                </Link>
              </Button>
            </div>
          )}
          <div className="mt-6 grid gap-8 lg:grid-cols-[2fr_1fr]">
            <Section
              title="Today's payment activity"
              action={
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/finance/payments">
                    View all
                    <ArrowUpRight />
                  </Link>
                </Button>
              }
            >
              {!s ? (
                <FinanceSkeleton rows={5} />
              ) : payments.length === 0 ? (
                <FinanceEmpty title="No payment activity today" />
              ) : (
                <DataTable headers={["Time", "Type", "Guest", "Amount", "Method", "Status"]}>
                  {payments.slice(0, 5).map((p) => (
                    <tr key={p.id}>
                      <td className="num">{format(new Date(p.at), "HH:mm")}</td>
                      <td>Request</td>
                      <td>
                        <Link
                          to="/finance/payments/$id"
                          params={{ id: p.id }}
                          className="hover:text-accent"
                        >
                          {p.guest}
                        </Link>
                      </td>
                      <td>
                        <AmountDisplay amount={p.amount} />
                      </td>
                      <td>{p.method}</td>
                      <td>
                        <PaymentStatusPill status={p.status} />
                      </td>
                    </tr>
                  ))}
                </DataTable>
              )}
            </Section>
            <Section title="Reconciliation status">
              {!s ? (
                <Skeleton className="h-[300px]" />
              ) : (
                <div className="space-y-5">
                  <div>
                    <p className="label-caps">Business day</p>
                    <p className="num mt-1">{format(new Date(date + "T12:00"), "d MMM yyyy")}</p>
                  </div>
                  <PaymentStatusPill status={day?.status ?? "Open"} />
                  <dl className="space-y-4 text-[13px]">
                    {[
                      [
                        "Matched",
                        `${matched.length} transactions · ${formatCurrency(matched.reduce((n, p) => n + p.amount, 0))}`,
                      ],
                      [
                        "Unmatched",
                        `${payments.length - matched.length} transaction · ${formatCurrency(pending.reduce((n, p) => n + p.amount, 0))}`,
                      ],
                      ["Variance", formatCurrency(day?.variance ?? 0)],
                    ].map(([k, v]) => (
                      <div key={k} className="flex flex-wrap justify-between gap-2">
                        <dt className="text-muted-foreground">{k}</dt>
                        <dd
                          className={`num ${k === "Unmatched" ? "text-warning" : k === "Variance" ? "text-success" : ""}`}
                        >
                          {v}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {day?.closedAt && (
                    <p className="num text-xs text-muted-foreground">
                      Closed {format(new Date(day.closedAt), "d MMM · HH:mm")}
                    </p>
                  )}
                  <Button variant="outline" asChild>
                    <Link to="/finance/reconciliation">
                      Open reconciliation
                      <ArrowUpRight />
                    </Link>
                  </Button>
                </div>
              )}
            </Section>
          </div>
          <Section
            title="Recent invoices"
            action={
              <Button variant="ghost" asChild>
                <Link to="/finance/invoices">
                  View invoices
                  <ArrowUpRight />
                </Link>
              </Button>
            }
          >
            {!s ? (
              <FinanceSkeleton rows={5} />
            ) : (
              <DataTable headers={["Invoice", "Guest", "Issued", "Total", "Status"]}>
                {s.invoices.slice(0, 5).map((i) => (
                  <tr key={i.id}>
                    <td>
                      <Link
                        to="/finance/invoices/$id"
                        params={{ id: i.id }}
                        className="num hover:text-accent"
                      >
                        {i.id}
                      </Link>
                    </td>
                    <td>{i.guest}</td>
                    <td className="num">{formatDate(new Date(i.at))}</td>
                    <td>
                      <AmountDisplay amount={i.total} />
                    </td>
                    <td>
                      <PaymentStatusPill status={i.status} />
                    </td>
                  </tr>
                ))}
              </DataTable>
            )}
          </Section>
          {s && (
            <p className="text-xs text-muted-foreground">
              Bad debt written off{" "}
              <AmountDisplay
                amount={Object.values(s.folios).reduce((n, f) => n + f.writtenOff, 0)}
              />
            </p>
          )}
        </>
      )}
    </>
  );
}
