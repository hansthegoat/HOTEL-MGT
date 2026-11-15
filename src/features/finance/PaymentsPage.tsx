import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { format, subDays } from "date-fns";
import { Download, SlidersHorizontal, Search, ArrowUpDown } from "lucide-react";
import { getReservations } from "@/lib/mock-data";
import { useFinance } from "./use-finance";
import { exportRows } from "./export";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Segments, DataTable, Field } from "@/components/operations/Primitives";
import {
  AmountDisplay,
  CopyReference,
  PaymentStatusPill,
  FinanceSkeleton,
  FinanceEmpty,
} from "@/components/finance/Primitives";
import { Avatar } from "@/components/layout/UserMenu";
export function PaymentsPage() {
  const q = useFinance();
  const [status, setStatus] = useState("All");
  const [search, setSearch] = useState("");
  const [method, setMethod] = useState("All");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [day, setDay] = useState("");
  const [from, setFrom] = useState(format(subDays(new Date(), 7), "yyyy-MM-dd"));
  const [to, setTo] = useState(format(new Date(), "yyyy-MM-dd"));
  const [sort, setSort] = useState("date");
  const [asc, setAsc] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [page, setPage] = useState(0);
  const base = q.data?.payments ?? [];
  const rows = base
    .filter((p) => {
      const r = getReservations().find((r) => r.id === p.reservationId);
      return (
        (status === "All" ||
          (status === "Pending" ? p.status === "Pending Verification" : p.status === status)) &&
        (method === "All" || p.method === method) &&
        p.businessDate >= from &&
        p.businessDate <= to &&
        (!day || p.businessDate === day) &&
        (!min || p.amount >= Number(min)) &&
        (!max || p.amount <= Number(max)) &&
        `${p.guest} ${p.reference} ${r?.phone ?? ""} ${p.amount}`
          .toLowerCase()
          .includes(search.toLowerCase())
      );
    })
    .sort(
      (a, b) =>
        (sort === "amount"
          ? a.amount - b.amount
          : sort === "status"
            ? a.status.localeCompare(b.status)
            : a.at.localeCompare(b.at)) * (asc ? 1 : -1),
    );
  const filtered = status !== "All" || !!search || method !== "All" || !!min || !!max || !!day;
  const clear = () => {
    setStatus("All");
    setSearch("");
    setMethod("All");
    setMin("");
    setMax("");
    setDay("");
  };
  const header = (name: string, key: string) => (
    <Button
      variant="ghost"
      size="sm"
      className="px-0"
      onClick={() => {
        setSort(key);
        setAsc(sort === key ? !asc : false);
      }}
    >
      {name}
      <ArrowUpDown />
    </Button>
  );
  return (
    <>
      <PageHeader
        title="Payments"
        subtitle="All payment transactions"
        actions={
          <Button variant="ghost" onClick={() => exportRows("payments", rows)}>
            <Download />
            Export
          </Button>
        }
      />
      <div className="sticky top-14 z-10 mb-4 space-y-3 bg-background pb-3">
        <div className="overflow-x-auto">
          <Segments
            label="Payment status"
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(0);
            }}
            values={["All", "Confirmed", "Pending", "Failed", "Refunded", "Reversed"]}
          />
        </div>
        <div className="flex flex-wrap gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input
              aria-label="Search payments"
              placeholder="Search by guest, reference, phone, amount"
              className="h-11 pl-9"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
            />
          </div>
          <Field label="From">
            <Input
              type="date"
              aria-label="From date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </Field>
          <Field label="To">
            <Input
              type="date"
              aria-label="To date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </Field>
          <Button variant="outline" onClick={() => setSheet(true)}>
            <SlidersHorizontal />
            Filters
          </Button>
        </div>
      </div>
      {q.isError ? (
        <ErrorAlert message="Payments could not be loaded." onRetry={() => q.refetch()} />
      ) : q.isPending ? (
        <FinanceSkeleton />
      ) : rows.length === 0 ? (
        <FinanceEmpty filtered={filtered} clear={clear} />
      ) : (
        <>
          <DataTable
            headers={[
              header("Date / time", "date"),
              "Guest",
              header("Amount", "amount"),
              "Method",
              "Reference",
              header("Status", "status"),
              ...(from !== to ? ["Business day"] : []),
              "",
            ]}
          >
            {rows.slice(page * 50, page * 50 + 50).map((p) => (
              <tr key={p.id}>
                <td className="num">{format(new Date(p.at), "d MMM · HH:mm")}</td>
                <td>
                  <Link
                    to="/finance/payments/$id"
                    params={{ id: p.id }}
                    className="flex items-center gap-3"
                  >
                    <Avatar name={p.guest} />
                    <span>
                      <span className="block font-medium">{p.guest}</span>
                      <span className="num text-xs text-muted-foreground">
                        {getReservations().find((r) => r.id === p.reservationId)?.code}
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="text-right">
                  <AmountDisplay amount={p.amount} method={p.method} />
                </td>
                <td>
                  <PaymentStatusPill status={p.method} />
                </td>
                <td>
                  <CopyReference value={p.reference} />
                </td>
                <td>
                  <PaymentStatusPill status={p.status} />
                </td>
                {from !== to && (
                  <td className="num text-muted-foreground">
                    {format(new Date(p.businessDate + "T12:00"), "d MMM")}
                  </td>
                )}
                <td>
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/finance/payments/$id" params={{ id: p.id }}>
                      View
                    </Link>
                  </Button>
                </td>
              </tr>
            ))}
          </DataTable>
          <div className="mt-4 flex items-center justify-between">
            <span className="num text-xs text-muted-foreground">
              {Math.min(page * 50 + 1, rows.length)}–{Math.min((page + 1) * 50, rows.length)} of{" "}
              {rows.length}
            </span>
            <div>
              <Button variant="ghost" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button
                variant="ghost"
                disabled={(page + 1) * 50 >= rows.length}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      )}
      <Sheet open={sheet} onOpenChange={setSheet}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Payment filters</SheetTitle>
            <SheetDescription>Method, amount and business day</SheetDescription>
          </SheetHeader>
          <div className="mt-6 space-y-5">
            <Field label="Method">
              <select
                className="h-11 rounded-md border border-border bg-card px-3"
                value={method}
                onChange={(e) => setMethod(e.target.value)}
              >
                {["All", "MoMo", "Card", "Bank Transfer"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </Field>
            <Field label="Minimum amount">
              <Input type="number" value={min} onChange={(e) => setMin(e.target.value)} />
            </Field>
            <Field label="Maximum amount">
              <Input type="number" value={max} onChange={(e) => setMax(e.target.value)} />
            </Field>
            <Field label="Business day">
              <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
            </Field>
            <Button
              className="w-full"
              onClick={() => {
                setPage(0);
                setSheet(false);
              }}
            >
              Apply filters
            </Button>
            <Button variant="ghost" onClick={clear}>
              Clear filters
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
