import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Printer, ArrowUpRight, RefreshCw, Lock } from "lucide-react";
import { getStaff } from "@/lib/auth";
import { getPayments, confirmPayment } from "@/lib/api/finance";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Avatar } from "@/components/layout/UserMenu";
import { Section, DataTable } from "@/components/operations/Primitives";
import { AmountDisplay, CopyReference, PaymentStatusPill, PaymentTimeline, FinanceSkeleton, FinanceEmpty, Facts } from "@/components/finance/Primitives";
import { toast } from "sonner";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { friendlyError } from "@/lib/errors";
import { useOnline, OFFLINE_REASON } from "@/hooks/use-online";

export function PaymentDetailPage({ id }: { id: string }) {
  const qc = useQueryClient();
  const online = useOnline();
  const once = useSingleFlight();
  const { data: payments, isLoading, isError, refetch } = useQuery({
    queryKey: ["payments"],
    queryFn: getPayments,
  });

  const [receipt, setReceipt] = useState(false);
  const [webhook, setWebhook] = useState(false);
  
  const p = payments?.find((payment) => payment.id === id);
  const role = getStaff().role;
  const limited = role === "Reception";

  // Simulate the Paystack Webhook confirming the payment
  const confirmMutation = useMutation({
    mutationFn: () => confirmPayment(p!.id),
    onSuccess: (result) => {
      if (!result.changed) toast.info("Payment was already confirmed", { description: "Nothing was applied twice." });
      else toast.success("Payment confirmed successfully", { description: "Folio balance has been updated." });
      qc.invalidateQueries({ queryKey: ["payments"] });
      qc.invalidateQueries({ queryKey: ["reservations"] });
      qc.invalidateQueries({ queryKey: ["overview"] });
    },
    onError: (err: unknown) => toast.error("Failed to confirm", { description: friendlyError(err) })
  });

  if (isError) return <ErrorAlert message="Payment could not be loaded." onRetry={() => refetch()} />;
  if (isLoading) return <FinanceSkeleton detail />;
  if (!p) return <FinanceEmpty title="Payment not found" />;

  return (
    <>
      <PageHeader
        title={p.id.substring(0, 8).toUpperCase()}
        subtitle={
          <span className="flex flex-wrap items-center gap-3">
            <AmountDisplay amount={p.amount} large />
            <PaymentStatusPill status={p.status} />
          </span>
        }
        actions={
          <>
            {!limited && p.status === "Pending Verification" && (
              <Button
                variant="outline"
                disabled={confirmMutation.isPending || !online}
                onClick={() => once((done) => confirmMutation.mutate(undefined, { onSettled: done }))}
              >
                <RefreshCw className={confirmMutation.isPending ? "animate-spin" : ""} />
                {online ? "Recheck provider" : OFFLINE_REASON}
              </Button>
            )}
            {!limited && (
              <Button variant="ghost" onClick={() => setReceipt(true)}>
                <Printer /> Print receipt
              </Button>
            )}
          </>
        }
      />
      
      <p className="mb-6 text-[13px] text-muted-foreground">
        {p.guest} ·{" "}
        <Link to="/reservations/$id" params={{ id: p.reservationId! }} className="num text-accent">
          {p.reservationId?.substring(0,8).toUpperCase()}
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
              ["Reservation", <Link to="/reservations/$id" params={{ id: p.reservationId! }}>{p.reservationId?.substring(0,8).toUpperCase()}</Link>],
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
                  ["Reservation", <Link to="/reservations/$id" params={{ id: p.reservationId! }} className="num text-accent">{p.reservationId?.substring(0,8).toUpperCase()}</Link>],
                  ["Method", p.method],
                  ["Provider reference", <CopyReference value={p.reference} />],
                  ["Provider transaction ID", <CopyReference value={p.transactionId} />],
                  ["Gross amount", <AmountDisplay amount={p.amount} />],
                  ["Provider fee", <AmountDisplay amount={p.fee} />],
                  ["Net amount", <AmountDisplay amount={p.amount - p.fee} />],
                  ["Currency", "GHS"],
                  ["Business date", <span className="num">{format(new Date(p.businessDate + "T12:00"), "EEE, d MMM yyyy")}</span>],
                  ["Posted at", <span className="num">{format(new Date(p.at), "d MMM · HH:mm:ss")}</span>],
                  ["Idempotency key", <CopyReference value={p.idempotencyKey} />],
                  ["Verified by", p.verified],
                ]}
              />
            </Section>
            
            <Section title="Trust trail">
              <PaymentTimeline events={p.events as any} />
              {p.status === "Pending Verification" && (
                <p className="mt-5 text-xs text-warning">
                  Webhook receipt → signature verification → amount matching → posting remain pending.
                </p>
              )}
              <Button variant="ghost" className="mt-5" onClick={() => setWebhook(true)}>
                Open webhook log <ArrowUpRight />
              </Button>
            </Section>
            
            <Section title="Folio impact">
              <Facts
                items={[
                  ["Previous balance", <AmountDisplay amount={p.before} />],
                  ["This payment", <AmountDisplay amount={p.status === "Pending Verification" ? 0 : p.amount} negative />],
                  ["New balance", <AmountDisplay amount={p.balance ?? 0} />],
                  ["Folio", <Button asChild variant="link"><Link to="/reservations/$id" params={{ id: p.reservationId! }}>View folio</Link></Button>],
                ]}
              />
            </Section>
            
            <Section title="Refunds">
              <FinanceEmpty title="No refunds on this payment" />
            </Section>
          </div>
          
          <div>
            <Section title="Guest">
              <div className="flex items-center gap-3">
                <Avatar name={p.guest} />
                <p className="font-medium">{p.guest}</p>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">{p.guestEmail}</p>
              <p className="num mt-1 text-xs text-muted-foreground">{p.guestPhone}</p>
            </Section>
            
            <Section title="Audit">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Lock className="size-4" /> Posted amounts cannot be edited
              </div>
              <p className="mt-4 text-xs text-muted-foreground">No edits to this posted payment.</p>
              {['Owner','Manager','Finance/Admin'].includes(role) && (
                <Button asChild variant="ghost" className="mt-3">
                  <Link to="/audit">View audit trail</Link>
                </Button>
              )}
            </Section>
          </div>
        </div>
      )}
      
      {/* Webhook Log Sheet */}
      {webhook && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setWebhook(false)}>
          <div className="w-full max-w-2xl rounded-lg bg-card p-6 shadow-xl" onClick={e => e.stopPropagation()}>
            <h2 className="text-lg font-medium">Webhook log</h2>
            <p className="text-sm text-muted-foreground mb-4">Redacted gateway event</p>
            <pre className="overflow-x-auto rounded-md bg-hover p-4 text-xs">
              {JSON.stringify({
                provider_reference: p.reference,
                transaction_id: p.transactionId,
                amount: p.amount,
                currency: "GHS",
                signature: "[REDACTED]",
                verified: p.status === "Confirmed",
              }, null, 2)}
            </pre>
            <Button className="mt-4" onClick={() => setWebhook(false)}>Close</Button>
          </div>
        </div>
      )}
    </>
  );
}