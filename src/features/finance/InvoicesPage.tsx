import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Printer, ArrowLeft } from "lucide-react";
import { getStaff } from "@/lib/auth";
import { ownerFinance, voidInvoice, issueCreditNote } from "@/lib/finance";
import { formatDate } from "@/lib/utils";
import { useFinance, useFinanceAction } from "./use-finance";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable, Segments, ConfirmDialog } from "@/components/operations/Primitives";
import {
  AmountDisplay,
  CopyReference,
  PaymentStatusPill,
  FinanceSkeleton,
  FinanceEmpty,
} from "@/components/finance/Primitives";
import { InvoiceLayout } from "@/components/finance/InvoiceLayout";
export function InvoicesPage({ credit = false }: { credit?: boolean }) {
  const q = useFinance();
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState("All");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const now = new Date();
  const rows =
    (credit ? q.data?.creditNotes : q.data?.invoices)?.filter((i) => {
      const d = new Date(i.at);
      return (
        `${i.id} ${i.guest} ${i.reservationId}`.toLowerCase().includes(search.toLowerCase()) &&
        (period === "All" ||
          (period === "This month" &&
            d.getMonth() === now.getMonth() &&
            d.getFullYear() === now.getFullYear()) ||
          (period === "Last month" &&
            d.getMonth() === new Date(now.getFullYear(), now.getMonth() - 1).getMonth()) ||
          (period === "Date range" && (!from || i.at >= from) && (!to || i.at <= to + "T23:59:59")))
      );
    }) ?? [];
  return (
    <>
      <PageHeader
        title={credit ? "Credit notes" : "Tax invoices"}
        subtitle={
          credit ? "Credits referencing original tax invoices" : "Issued to guests per stay"
        }
      />
      <div className="mb-4 space-y-3">
        <div className="overflow-x-auto">
          <Segments
            label="Invoice period"
            values={["All", "This month", "Last month", "Date range"]}
            value={period}
            onChange={setPeriod}
          />
        </div>
        <Input
          aria-label="Search invoices"
          placeholder="Invoice number, guest or reservation"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {period === "Date range" && (
          <div className="flex gap-3">
            <Input
              type="date"
              aria-label="Invoice from"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
            <Input
              type="date"
              aria-label="Invoice to"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
        )}
      </div>
      {q.isError ? (
        <ErrorAlert message="Invoices could not be loaded." onRetry={() => q.refetch()} />
      ) : q.isPending ? (
        <FinanceSkeleton />
      ) : rows.length === 0 ? (
        <FinanceEmpty
          title={credit ? "No credit notes" : "No tax invoices"}
          filtered={!!search || period !== "All"}
          clear={() => {
            setSearch("");
            setPeriod("All");
          }}
        />
      ) : (
        <DataTable
          headers={[
            credit ? "Credit note #" : "Invoice #",
            "Guest",
            "Reservation",
            "Issued",
            "Total",
            "Tax",
            "Status",
            "",
          ]}
        >
          {rows.map((i) => (
            <tr key={i.id}>
              <td>
                <CopyReference value={i.id} />
              </td>
              <td>{i.guest}</td>
              <td>
                <Link
                  to="/reservations/$id"
                  params={{ id: i.reservationId }}
                  className="num text-accent"
                >
                  {i.reservationId}
                </Link>
              </td>
              <td className="num">{formatDate(new Date(i.at))}</td>
              <td>
                <AmountDisplay amount={i.total} negative={credit} />
              </td>
              <td>
                <AmountDisplay amount={i.total - i.total / 1.21} />
              </td>
              <td>
                <PaymentStatusPill status={i.status} />
              </td>
              <td>
                <Button variant="ghost" asChild>
                  {credit ? (
                    <Link to="/finance/credit-notes/$id" params={{ id: i.id }}>
                      View
                    </Link>
                  ) : (
                    <Link to="/finance/invoices/$id" params={{ id: i.id }}>
                      View
                    </Link>
                  )}
                </Button>
              </td>
            </tr>
          ))}
        </DataTable>
      )}
    </>
  );
}
export function InvoiceDetailPage({ id, credit = false }: { id: string; credit?: boolean }) {
  const q = useFinance();
  const a = useFinanceAction();
  const nav = useNavigate();
  const role = getStaff().role;
  const [action, setAction] = useState("");
  const inv = (credit ? q.data?.creditNotes : q.data?.invoices)?.find((i) => i.id === id);
  if (q.isError)
    return <ErrorAlert message="Invoice could not be loaded." onRetry={() => q.refetch()} />;
  if (q.isPending) return <FinanceSkeleton detail />;
  if (!inv) return <FinanceEmpty title={credit ? "Credit note not found" : "Invoice not found"} />;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-2 print:hidden">
        <Button
          variant="ghost"
          onClick={() => nav({ to: credit ? "/finance/credit-notes" : "/finance/invoices" })}
        >
          <ArrowLeft />
          Back
        </Button>
        <Button variant="outline" onClick={() => window.print()}>
          <Printer />
          Print
        </Button>
        {!credit && inv.status === "Issued" && ownerFinance(role) && (
          <Button variant="ghost" onClick={() => setAction("credit")}>
            Issue credit note
          </Button>
        )}
        {!credit && inv.status === "Issued" && role === "Owner" && (
          <Button variant="ghost" onClick={() => setAction("void")}>
            Void
          </Button>
        )}
        <PaymentStatusPill status={inv.status} />
      </div>
      <InvoiceLayout
        invoice={inv}
        payment={q.data?.payments.find((p) => p.id === inv.paymentId)}
        variant={credit ? "credit" : "invoice"}
      />
      <ConfirmDialog
        open={!!action}
        onClose={() => setAction("")}
        title={action === "void" ? "Void tax invoice?" : "Issue full credit note?"}
        description="This creates an immutable audited record. Original invoice numbering remains unchanged."
        requireReason
        freeReason
        onConfirm={(reason) =>
          a.run(
            () =>
              action === "void" ? voidInvoice(id, reason, role) : issueCreditNote(id, reason, role),
            "Invoice action recorded",
          )
        }
      />
    </>
  );
}
