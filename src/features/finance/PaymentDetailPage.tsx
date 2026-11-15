import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import { Printer, ArrowUpRight, RefreshCw, Lock } from "lucide-react";
import { getStaff } from "@/lib/auth";
import { api, getReservations } from "@/lib/mock-data";
import { manualOwner, manualRefund, refundable } from "@/lib/finance";
import { useFinance, useFinanceAction } from "./use-finance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Avatar } from "@/components/layout/UserMenu";
import { Section, DataTable, Field } from "@/components/operations/Primitives";
import {
  AmountDisplay,
  CopyReference,
  PaymentStatusPill,
  MaskedAccount,
  ApprovalBadge,
  PaymentTimeline,
  FinanceSkeleton,
  FinanceEmpty,
  Facts,
} from "@/components/finance/Primitives";
import { InvoiceLayout } from "@/components/finance/InvoiceLayout";
export function PaymentDetailPage({ id }: { id: string }) {
  const q = useFinance();
  const a = useFinanceAction();
  const role = getStaff().role;
  const [receipt, setReceipt] = useState(false);
  const [webhook, setWebhook] = useState(false);
  const [manual, setManual] = useState(false);
  const [reason, setReason] = useState("");
  const [evidence, setEvidence] = useState("");
  const [beneficiary, setBeneficiary] = useState("");
  const [phrase, setPhrase] = useState("");
  const [responsibility, setResponsibility] = useState(false);
  const p = q.data?.payments.find((p) => p.id === id);
  if (q.isError)
    return <ErrorAlert message="Payment could not be loaded." onRetry={() => q.refetch()} />;
  if (q.isPending) return <FinanceSkeleton detail />;
  if (!p) return <FinanceEmpty title="Payment not found" />;
  const guest = getReservations().find((r) => r.id === p.reservationId);
  const refunds = q.data?.refunds.filter((r) => r.paymentId === id) ?? [];
  const inv = q.data?.invoices.find((i) => i.paymentId === id);
  const limited = role === "Reception";
  return (
    <>
      <PageHeader
        title={p.id}
        subtitle={
          <span className="flex flex-wrap items-center gap-3">
            <AmountDisplay amount={p.amount} large />
            <PaymentStatusPill status={p.status} />
          </span>
        }
        actions={
          <>
            {!limited && p.status === "Confirmed" && p.supportsSource && refundable(id) > 0 && (
              <Button variant="outline" asChild>
                <Link to="/finance/refunds/new" search={{ payment: id }}>
                  Issue refund
                </Link>
              </Button>
            )}
            {!limited && p.status === "Pending Verification" && (
              <Button
                variant="outline"
                disabled={a.busy}
                onClick={() => a.run(() => api.finance.recheck(id, role), "Checking provider…")}
              >
                <RefreshCw />
                Recheck provider
              </Button>
            )}
            {!limited && !p.supportsSource && p.status === "Confirmed" && manualOwner(role) && (
              <Button variant="destructive" onClick={() => setManual(true)}>
                Manual refund exception
              </Button>
            )}
            {!limited && (
              <Button variant="ghost" onClick={() => setReceipt(true)}>
                <Printer />
                Print receipt
              </Button>
            )}
          </>
        }
      />
      <p className="mb-6 text-[13px] text-muted-foreground">
        {p.guest} ·{" "}
        <Link to="/reservations/$id" params={{ id: p.reservationId }} className="num text-accent">
          {guest?.code}
        </Link>{" "}
        · {p.method} ·{" "}
        <time className="num">{format(new Date(p.at), "EEE, d MMM yyyy · HH:mm")}</time>
      </p>
      {limited ? (
        <Section title="Payment status">
          <Facts
            items={[
              ["Amount", <AmountDisplay amount={p.amount} />],
              ["Status", <PaymentStatusPill status={p.status} />],
              [
                "Reservation",
                <Link to="/reservations/$id" params={{ id: p.reservationId }}>
                  {guest?.code}
                </Link>,
              ],
            ]}
          />
        </Section>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
          <div>
            <Section title="Transaction summary">
              <Facts
                items={[
                  ["Guest", p.guest],
                  [
                    "Reservation",
                    <Link
                      to="/reservations/$id"
                      params={{ id: p.reservationId }}
                      className="num text-accent"
                    >
                      {guest?.code}
                    </Link>,
                  ],
                  ["Method", p.method],
                  ["Provider reference", <CopyReference value={p.reference} />],
                  ["Provider transaction ID", <CopyReference value={p.transactionId} />],
                  ["Gross amount", <AmountDisplay amount={p.amount} />],
                  ["Provider fee", <AmountDisplay amount={p.fee} />],
                  ["Net amount", <AmountDisplay amount={p.amount - p.fee} />],
                  ["Currency", "GHS"],
                  [
                    "Business date",
                    <span className="num">
                      {format(new Date(p.businessDate + "T12:00"), "EEE, d MMM yyyy")}
                    </span>,
                  ],
                  [
                    "Posted at",
                    <span className="num">{format(new Date(p.at), "d MMM · HH:mm:ss")}</span>,
                  ],
                  ["Idempotency key", <CopyReference value={p.idempotencyKey} />],
                  [
                    "Verified by",
                    p.status === "Pending Verification"
                      ? "Awaiting verified gateway webhook"
                      : p.verified,
                  ],
                ]}
              />
            </Section>
            <Section title="Trust trail">
              <PaymentTimeline events={p.events} />
              {p.status === "Pending Verification" && (
                <p className="mt-5 text-xs text-warning">
                  Webhook receipt → signature verification → amount matching → posting remain
                  pending.
                </p>
              )}
              <Button variant="ghost" className="mt-5" onClick={() => setWebhook(true)}>
                Open webhook log
                <ArrowUpRight />
              </Button>
            </Section>
            <Section title="Folio impact">
              <Facts
                items={[
                  ["Previous balance", <AmountDisplay amount={p.before} />],
                  [
                    "This payment",
                    <AmountDisplay
                      amount={
                        p.status === "Pending Verification" || p.status === "Failed" ? 0 : p.amount
                      }
                      negative
                    />,
                  ],
                  [
                    "New balance",
                    <AmountDisplay amount={q.data?.folios[p.reservationId]?.balance ?? 0} />,
                  ],
                  [
                    "Folio",
                    <Button asChild variant="link">
                      <Link to="/reservations/$id" params={{ id: p.reservationId }}>
                        View folio
                      </Link>
                    </Button>,
                  ],
                ]}
              />
            </Section>
            <Section title="Refunds">
              {refunds.length === 0 ? (
                <FinanceEmpty title="No refunds on this payment" />
              ) : (
                <DataTable headers={["Date", "Amount", "Destination", "Status", "Approval"]}>
                  {refunds.map((r) => (
                    <tr key={r.id}>
                      <td className="num">{format(new Date(r.at), "d MMM · HH:mm")}</td>
                      <td>
                        <AmountDisplay amount={r.amount} negative />
                      </td>
                      <td>
                        <MaskedAccount
                          value={
                            r.manual && role !== "Owner"
                              ? "Owner exception · restricted"
                              : r.beneficiary
                          }
                        />
                      </td>
                      <td>
                        <PaymentStatusPill status={r.status} />
                      </td>
                      <td>
                        <ApprovalBadge status={r.approval === "None" ? "Approved" : r.approval} />
                      </td>
                    </tr>
                  ))}
                </DataTable>
              )}
            </Section>
          </div>
          <div>
            <Section title="Guest">
              <div className="flex items-center gap-3">
                <Avatar name={p.guest} />
                <p className="font-medium">{p.guest}</p>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">{guest?.email}</p>
              <p className="num mt-1 text-xs text-muted-foreground">{guest?.phone}</p>
              <p className="mt-4 text-xs text-muted-foreground">
                Lifetime payments{" "}
                <AmountDisplay
                  amount={
                    q.data?.payments
                      .filter((x) => x.guest === p.guest && x.status === "Confirmed")
                      .reduce((n, x) => n + x.amount, 0) ?? 0
                  }
                />
              </p>
            </Section>
            {(p.method === "Bank Transfer" || refunds.some((r) => r.manual)) && (
              <Section title="Approval">
                <ApprovalBadge status="Approved" />
                <p className="mt-3 text-xs">
                  {p.method === "Bank Transfer"
                    ? "Bank transfer verified by owner. Provider statement evidence: BT-2401. Posted amount remains immutable."
                    : "Manual refund exception — awaiting independent finance review."}
                </p>
              </Section>
            )}
            <Section title="Audit">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Lock className="size-4" />
                Posted amounts cannot be edited
              </div>
              <p className="mt-4 text-xs text-muted-foreground">No edits to this posted payment.</p>
              {['Owner','Manager','Finance/Admin'].includes(role) && <Button asChild variant="ghost" className="mt-3"><Link to="/audit">View audit trail</Link></Button>}
            </Section>
          </div>
        </div>
      )}
      <Sheet open={webhook} onOpenChange={setWebhook}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Webhook log</SheetTitle>
            <SheetDescription>Redacted mock gateway event</SheetDescription>
          </SheetHeader>
          <pre className="mt-6 overflow-x-auto rounded-md bg-hover p-4 text-xs">
            {JSON.stringify(
              {
                provider_reference: p.reference,
                transaction_id: p.transactionId,
                amount: p.amount,
                currency: "GHS",
                signature: "[REDACTED]",
                beneficiary: "[REDACTED]",
                verified: p.status !== "Pending Verification" && p.status !== "Failed",
                events: p.events,
              },
              null,
              2,
            )}
          </pre>
        </SheetContent>
      </Sheet>
      <Dialog open={receipt} onOpenChange={setReceipt}>
        <DialogContent className="receipt-dialog max-h-[90dvh] max-w-[850px] overflow-y-auto">
          <DialogHeader className="print:hidden">
            <DialogTitle>Payment receipt</DialogTitle>
            <DialogDescription>{p.reference}</DialogDescription>
            <div className="flex gap-2">
              <Button onClick={() => window.print()}>
                <Printer />
                Print
              </Button>
              <Button variant="ghost" onClick={() => window.print()}>
                Download PDF
              </Button>
            </div>
          </DialogHeader>
          <InvoiceLayout payment={p} invoice={inv} variant="receipt" />
        </DialogContent>
      </Dialog>
      <Dialog open={manual} onOpenChange={setManual}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto border-danger">
          <DialogHeader>
            <DialogTitle className="text-danger">Manual refund — exception</DialogTitle>
            <DialogDescription>
              This refund is NOT going to the original payment source. Use only when the provider
              does not support refund-to-source.
            </DialogDescription>
          </DialogHeader>
          <Field label="Reason">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <Field label="Evidence reference">
            <Input value={evidence} onChange={(e) => setEvidence(e.target.value)} />
          </Field>
          <Field label="Beneficiary account">
            <Input value={beneficiary} onChange={(e) => setBeneficiary(e.target.value)} />
          </Field>
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              checked={responsibility}
              onChange={(e) => setResponsibility(e.target.checked)}
            />
            I take responsibility for this exception
          </label>
          <Field label="Type REFUND EXCEPTION">
            <Input
              className="border-danger"
              aria-label="Exception confirmation"
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
            />
          </Field>
          <Button
            variant="destructive"
            disabled={
              reason.trim().length < 10 ||
              !evidence.trim() ||
              !beneficiary.trim() ||
              !responsibility ||
              phrase !== "REFUND EXCEPTION" ||
              a.busy
            }
            onClick={() =>
              a.run(
                () =>
                  manualRefund(
                    { paymentId: id, reason, evidence, beneficiary, responsibility, phrase },
                    role,
                  ),
                "Manual exception sent for independent finance review",
                () => setManual(false),
              )
            }
          >
            Request manual exception
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
