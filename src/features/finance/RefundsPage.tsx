import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { format } from "date-fns";
import { Lock } from "lucide-react";
import { getStaff } from "@/lib/auth";
import { api } from "@/lib/mock-data";
import { refundable, refundApproval } from "@/lib/finance";
import { useFinance, useFinanceAction } from "./use-finance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Field, Section, DataTable, Segments } from "@/components/operations/Primitives";
import {
  AmountDisplay,
  CopyReference,
  MaskedAccount,
  PaymentStatusPill,
  FinanceSkeleton,
  FinanceEmpty,
  DisabledAction,
} from "@/components/finance/Primitives";
export function RefundsPage() {
  const q = useFinance();
  const [status, setStatus] = useState("All");
  const rows =
    q.data?.refunds.filter(
      (r) =>
        status === "All" ||
        (status === "Pending"
          ? ["Pending Approval", "Processing"].includes(r.status)
          : r.status === status),
    ) ?? [];
  return (
    <>
      <PageHeader
        title="Refunds"
        actions={
          <DisabledAction tip="Refunds are initiated from a payment">
            <Button disabled>New refund</Button>
          </DisabledAction>
        }
      />
      <div className="mb-4">
        <Segments
          label="Refund status"
          values={["All", "Pending", "Completed", "Failed"]}
          value={status}
          onChange={setStatus}
        />
      </div>
      {q.isError ? (
        <ErrorAlert message="Refunds could not be loaded." onRetry={() => q.refetch()} />
      ) : q.isPending ? (
        <FinanceSkeleton />
      ) : rows.length === 0 ? (
        <FinanceEmpty
          title="No refunds"
          filtered={status !== "All"}
          clear={() => setStatus("All")}
        />
      ) : (
        <DataTable
          headers={["Date", "Guest", "Original payment", "Amount", "Destination", "Status", ""]}
        >
          {rows.map((r) => {
            const p = q.data?.payments.find((p) => p.id === r.paymentId);
            return (
              <tr key={r.id}>
                <td className="num">{format(new Date(r.at), "EEE, d MMM yyyy")}</td>
                <td>{p?.guest}</td>
                <td>
                  <Link
                    to="/finance/payments/$id"
                    params={{ id: r.paymentId }}
                    className="num text-accent"
                  >
                    {r.paymentId}
                  </Link>
                </td>
                <td>
                  <AmountDisplay amount={r.amount} negative />
                </td>
                <td>
                  <MaskedAccount
                    value={
                      r.manual && getStaff().role !== "Owner"
                        ? "Owner exception · restricted"
                        : r.beneficiary
                    }
                  />
                </td>
                <td>
                  <PaymentStatusPill status={r.status} />
                </td>
                <td>
                  <Button asChild variant="ghost">
                    <Link to="/finance/payments/$id" params={{ id: r.paymentId }}>
                      View
                    </Link>
                  </Button>
                </td>
              </tr>
            );
          })}
        </DataTable>
      )}
    </>
  );
}
export function NewRefundPage({ paymentId }: { paymentId?: string | undefined }) {
  const q = useFinance();
  const a = useFinanceAction();
  const nav = useNavigate();
  const role = getStaff().role;
  const [id, setId] = useState(paymentId ?? "");
  const [search, setSearch] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [other, setOther] = useState("");
  const [notes, setNotes] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [step, setStep] = useState(1);
  const p = q.data?.payments.find((p) => p.id === id);
  const balance = p ? refundable(p.id) : 0;
  const value = amount === "" ? balance : Number(amount);
  const approval = p
    ? refundApproval(value, q.data?.folios[p.reservationId]?.charges ?? p.amount)
    : "None";
  const valid =
    !!p &&
    p.supportsSource &&
    ["Confirmed", "Refunded"].includes(p.status) &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= balance &&
    !!reason &&
    (reason !== "Other" || other.trim().length >= 10);
  return (
    <div className="mx-auto max-w-[560px]">
      <PageHeader title="Request refund" subtitle="Return funds to original payment source" />
      {q.isError ? (
        <ErrorAlert
          message="Refundable payments could not be loaded."
          onRetry={() => q.refetch()}
        />
      ) : q.isPending ? (
        <FinanceSkeleton detail />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid || !confirmed) return;
            a.run(
              async () => {
                await api.finance.refund(
                  {
                    paymentId: id,
                    amount: value,
                    reason: reason === "Other" ? other : reason,
                    notes,
                    confirmed,
                  },
                  role,
                );
                nav({ to: "/finance/payments/$id", params: { id } });
              },
              approval === "None"
                ? "Refund requested · returning to source"
                : `Refund sent for ${approval.toLowerCase()} approval`,
            );
          }}
        >
          <Section title="Original payment">
            <Field label="Search payments">
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Reference, guest or amount"
              />
            </Field>
            <Field label="Select payment">
              <select
                aria-label="Select payment"
                required
                className="mt-3 h-11 rounded-md border border-border bg-card px-3"
                value={id}
                onChange={(e) => {
                  setId(e.target.value);
                  setAmount("");
                  setStep(1);
                }}
              >
                <option value="">Select confirmed payment</option>
                {q.data?.payments
                  .filter(
                    (p) =>
                      ["Confirmed", "Refunded"].includes(p.status) &&
                      refundable(p.id) > 0 &&
                      (`${p.guest} ${p.reference} ${p.amount}`
                        .toLowerCase()
                        .includes(search.toLowerCase()) ||
                        p.id === id),
                  )
                  .map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.guest} · {p.reference} · GHS {p.amount.toFixed(2)}
                    </option>
                  ))}
              </select>
            </Field>
            {p && (
              <div className="mt-5 space-y-3">
                <p>
                  {p.guest} · {p.method}
                </p>
                <AmountDisplay amount={p.amount} />
                <div>
                  <CopyReference value={p.reference} />
                </div>
                <p className="num text-xs text-muted-foreground">
                  Confirmed {format(new Date(p.at), "EEE, d MMM yyyy · HH:mm")}
                </p>
                <p className="label-caps">Refundable balance</p>
                <AmountDisplay amount={balance} large />
                <p className="text-xs text-muted-foreground">
                  This refund will return to the original payment source only.
                </p>
                {!p.supportsSource && (
                  <p className="text-danger">
                    Provider does not support refunds to source. An owner must open the separate
                    manual exception from payment detail.
                  </p>
                )}
              </div>
            )}
          </Section>
          {p && step === 1 && (
            <>
              <Section title="Refund details">
                <Field label="Amount (GHS)">
                  <Input
                    aria-label="Refund amount"
                    type="number"
                    min="0.01"
                    max={balance}
                    step="0.01"
                    value={amount === "" ? balance : amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                  />
                </Field>
                <p className="mt-2 text-xs text-muted-foreground">
                  Cannot exceed <AmountDisplay amount={balance} />
                </p>
                {value > balance && (
                  <p role="alert" className="mt-2 text-danger">
                    Amount exceeds refundable balance
                  </p>
                )}
                {approval !== "None" && (
                  <div
                    className={`mt-4 rounded-md border p-3 text-[13px] ${approval === "Owner + Finance" ? "border-danger/20 bg-danger/10 text-danger" : "border-warning/20 bg-warning/10 text-warning"}`}
                  >
                    Requires {approval.toLowerCase()} approval. It will be routed to the Approval
                    Queue.
                  </div>
                )}
                <div className="mt-5 rounded-lg border border-border p-4">
                  <p className="mb-3 flex items-center gap-2 font-medium">
                    <Lock className="size-4" />
                    Refund to source
                  </p>
                  <MaskedAccount value={p.beneficiary} />
                  <p className="mt-3 text-xs text-muted-foreground">
                    Refunds always return to the original payment method.
                  </p>
                </div>
              </Section>
              <Section title="Reason">
                <Field label="Refund reason">
                  <select
                    aria-label="Refund reason"
                    required
                    className="h-11 rounded-md border border-border bg-card px-3"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  >
                    <option value="">Select a reason</option>
                    {[
                      "Guest requested",
                      "Cancellation",
                      "Overcharge",
                      "Service issue",
                      "Payment error",
                      "Other",
                    ].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </Field>
                {reason === "Other" && (
                  <Field label="Describe reason">
                    <Textarea
                      required
                      minLength={10}
                      value={other}
                      onChange={(e) => setOther(e.target.value)}
                    />
                  </Field>
                )}
                <Field label="Notes (optional)">
                  <Textarea
                    className="mt-3"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </Field>
              </Section>
            </>
          )}
          {p && step === 2 && (
            <Section title="Review">
              <p className="mb-5">
                Refund <AmountDisplay amount={value} /> to <MaskedAccount value={p.beneficiary} />?
              </p>
              <div className="space-y-4 text-[13px]">
                <p>
                  Amount: <AmountDisplay amount={value} />
                </p>
                <p>
                  Destination: <MaskedAccount value={p.beneficiary} />
                </p>
                <p>Reason: {reason === "Other" ? other : reason}</p>
                <p>
                  Refundable after refund: <AmountDisplay amount={balance - value} />
                </p>
                {approval !== "None" && (
                  <p className="rounded-md bg-warning/10 p-3 text-warning">
                    Will be routed for {approval.toLowerCase()} approval before processing
                  </p>
                )}
                <label className="flex min-h-11 items-start gap-3 py-3">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  I confirm this refund returns to the original payment source
                </label>
              </div>
            </Section>
          )}
          <div className="sticky bottom-14 flex justify-end gap-2 border-t border-border bg-background py-4 md:bottom-0">
            <Button
              type="button"
              variant="ghost"
              onClick={() => (step === 2 ? setStep(1) : nav({ to: "/finance/refunds" }))}
            >
              {step === 2 ? "Back" : "Cancel"}
            </Button>
            {step === 1 ? (
              <Button type="button" disabled={!valid} onClick={() => setStep(2)}>
                Review refund
              </Button>
            ) : (
              <Button type="submit" disabled={!valid || !confirmed || a.busy}>
                {a.busy
                  ? "Requesting…"
                  : approval === "None"
                    ? "Request refund"
                    : "Send for approval"}
              </Button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
