import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, addDays } from "date-fns";
import { Download, BarChart3 } from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
} from "recharts";
import { api } from "@/lib/mock-data";
import { getStaff } from "@/lib/auth";
import { sectionValue } from "@/lib/configuration";
import { exportRows } from "@/features/finance/export";
import { formatCurrency, formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Section,
  Field,
  DataTable,
  LoadingState,
  Segments,
} from "@/components/operations/Primitives";
export function ReportsPage() {
  const [start, setStart] = useState(format(addDays(new Date(), -29), "yyyy-MM-dd")),
    [end, setEnd] = useState(format(new Date(), "yyyy-MM-dd")),
    [tab, setTab] = useState("Hospitality");
  const q = useQuery({
    queryKey: ["hospitality", "reports", start, end, getStaff().role],
    queryFn: () => api.hospitality.reports(start, end, getStaff().role),
  });
  const d = q.data;
  const taxes = sectionValue("taxes", end);
  return (
    <>
      <PageHeader title="Reports" subtitle="Hospitality performance and Ghana tax compliance" />
      <div className="mb-6 flex flex-wrap items-end gap-4">
        <Field label="From">
          <Input
            aria-label="Report from"
            type="date"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </Field>
        <Field label="To">
          <Input
            aria-label="Report to"
            type="date"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </Field>
        <Segments values={["Hospitality", "Tax & compliance"]} value={tab} onChange={setTab} />
      </div>
      {q.isPending ? (
        <LoadingState />
      ) : q.isError ? (
        <ErrorAlert message={q.error.message} onRetry={() => q.refetch()} />
      ) : (
        d && (
          <>
            {tab === "Hospitality" ? (
              <>
                <div className="grid gap-6 border-y border-border py-6 sm:grid-cols-2 lg:grid-cols-5">
                  {(["occupancy", "adr", "revpar", "revenue", "alos"] as const).map((key, i) => {
                    const value = d.current[key],
                      previous = d.previous[key];
                    return (
                      <div key={key}>
                        <p className="label-caps">
                          {
                            [
                              "Occupancy rate",
                              "ADR",
                              "RevPAR",
                              "Total revenue",
                              "Avg. length of stay",
                            ][i]
                          }
                        </p>
                        <p className="num mt-3 text-xl">
                          {key === "occupancy"
                            ? `${value.toFixed(1)}%`
                            : key === "alos"
                              ? `${value.toFixed(1)} nights`
                              : formatCurrency(value)}
                        </p>
                        <p className="num mt-2 text-xs text-muted-foreground">
                          {previous
                            ? `${(((value - previous) / previous) * 100).toFixed(1)}%`
                            : "—"}{" "}
                          vs prior period
                        </p>
                      </div>
                    );
                  })}
                </div>
                {!d.current.nights ? (
                  <EmptyState icon={BarChart3} title="No occupied stays in this period" />
                ) : (
                  <>
                    <Section title="Occupancy trend · trailing 30 days">
                      <div className="h-72 min-w-0 num">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={d.trend}>
                            <CartesianGrid stroke="var(--border)" vertical={false} />
                            <XAxis
                              dataKey="date"
                              stroke="var(--muted-foreground)"
                              tick={{ fontSize: 11 }}
                              minTickGap={35}
                            />
                            <YAxis
                              stroke="var(--muted-foreground)"
                              tick={{ fontSize: 11 }}
                              unit="%"
                            />
                            <Tooltip />
                            <Line
                              type="monotone"
                              dataKey="occupancy"
                              stroke="var(--accent)"
                              strokeWidth={2}
                              dot={false}
                              isAnimationActive={false}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </Section>
                    <div className="grid gap-8 lg:grid-cols-2">
                      <Section title="Revenue by room type">
                        <div className="h-64 num">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={d.rooms} layout="vertical">
                              <XAxis
                                type="number"
                                stroke="var(--muted-foreground)"
                                tick={{ fontSize: 11 }}
                              />
                              <YAxis
                                dataKey="name"
                                type="category"
                                width={130}
                                tick={{ fontSize: 11 }}
                                stroke="var(--muted-foreground)"
                              />
                              <Tooltip formatter={(v) => formatCurrency(Number(v))} />
                              <Bar
                                dataKey="revenue"
                                fill="var(--accent)"
                                isAnimationActive={false}
                              />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </Section>
                      <Section title="Booking lead time · seeded sample">
                        <div className="h-64 num">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={d.leads}>
                              <XAxis
                                dataKey="name"
                                stroke="var(--muted-foreground)"
                                tick={{ fontSize: 11 }}
                              />
                              <YAxis stroke="var(--muted-foreground)" />
                              <Tooltip />
                              <Bar
                                dataKey="count"
                                fill="var(--foreground)"
                                isAnimationActive={false}
                              />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </Section>
                    </div>
                    <Section title="Channel / source breakdown">
                      <DataTable headers={["Source", "Reservations", "Share"]}>
                        {d.channels.map((c) => (
                          <tr key={c.name}>
                            <td>{c.name}</td>
                            <td className="num">{c.count}</td>
                            <td className="num">
                              {(
                                (c.count / (d.channels.reduce((n, c) => n + c.count, 0) || 1)) *
                                100
                              ).toFixed(1)}
                              %
                            </td>
                          </tr>
                        ))}
                      </DataTable>
                    </Section>
                  </>
                )}
                <p className="text-xs text-muted-foreground">
                  Revenue is allocated across occupied nights, excluding unpaid bookings and
                  no-shows. Prior period has equal duration.
                </p>
              </>
            ) : (
              <Section
                title="GRA tax breakdown"
                action={
                  <Button
                    variant="outline"
                    disabled={!d.tax.length}
                    onClick={() => exportRows(`serene-court-tax-${start}-${end}`, d.tax)}
                  >
                    <Download />
                    Export CSV
                  </Button>
                }
              >
                <p className="num mb-5 text-xs text-muted-foreground">
                  Configured rates as of {formatDate(new Date(end))}: VAT {Number(taxes["vat"])}% ·
                  NHIL {Number(taxes["nhil"])}% · GETFund {Number(taxes["getfund"])}% · Tourism{" "}
                  {taxes["levy"] ? Number(taxes["tourism"]) : 0}%
                </p>
                <p className="mb-4 text-xs text-muted-foreground">
                  Posted demo invoices retain VAT 15%, NHIL 2.5%, GETFund 2.5% and Tourism 1%. New
                  posting-time tax snapshots require Phase 7.
                </p>
                {d.tax.length ? (
                  <DataTable
                    headers={[
                      "Invoice",
                      "Date",
                      "Net",
                      "VAT 15%",
                      "NHIL 2.5%",
                      "GETFund 2.5%",
                      "Tourism 1%",
                      "Total",
                    ]}
                  >
                    {d.tax.map((t) => (
                      <tr key={t.id}>
                        <td>{t.id}</td>
                        <td className="num">{formatDate(new Date(t.date))}</td>
                        {(["net", "vat", "nhil", "getfund", "tourism", "total"] as const).map(
                          (k) => (
                            <td className="num" key={k}>
                              {formatCurrency(t[k])}
                            </td>
                          ),
                        )}
                      </tr>
                    ))}
                    <tr className="font-medium">
                      <td>Total</td>
                      <td />{" "}
                      {(["net", "vat", "nhil", "getfund", "tourism", "total"] as const).map((k) => (
                        <td className="num" key={k}>
                          {formatCurrency(d.tax.reduce((n, t) => n + t[k], 0))}
                        </td>
                      ))}
                    </tr>
                  </DataTable>
                ) : (
                  <EmptyState icon={BarChart3} title="No invoices in this period" />
                )}
              </Section>
            )}
          </>
        )
      )}
    </>
  );
}
