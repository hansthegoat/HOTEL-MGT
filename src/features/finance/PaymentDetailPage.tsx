import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, BedDouble, CheckCircle2, History, Lock, Receipt, ShieldCheck, Undo2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { getStaff } from "@/lib/auth";
import { getPayments, confirmPayment } from "@/lib/api/finance";
import { PageTransition } from "@/components/motion/PageTransition";
import { TextSwap } from "@/components/motion/TextSwap";
import { Panel } from "@/components/dashboard/Dashboard";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { EmptyState } from "@/components/shared/EmptyState";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CopyReference, MethodTag, PaymentStatusPill, PaymentTimeline } from "@/components/finance/Primitives";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { refundableFor } from "@/lib/api/refunds";
import { RequestRefundDialog } from "@/features/refunds/RequestRefundDialog";
import { kindsAllowed } from "@/features/refunds/rules";
import { friendlyError } from "@/lib/errors";
import { useOnline, OFFLINE_REASON } from "@/hooks/use-online";
import { formatCedis } from "@/lib/utils";
import { shortRef, type PaymentRow } from "./PaymentsPage";
import { ReceiptActions } from "@/features/receipts/ReceiptActions";

const CONFIRMERS = ["Owner", "Manager", "Finance/Admin"];

export function PaymentDetailPage({ id }: { id: string }) {
  const qc = useQueryClient();
  const online = useOnline();
  const once = useSingleFlight();
  const me = getStaff();
  const q = useQuery({ queryKey: ["payments"], queryFn: getPayments });
  const [done, setDone] = useState(false);
  const [refunding, setRefunding] = useState(false);
  const payment = q.data?.find((p) => p.id === id);
  // A refund can be asked for once the money has arrived, by owner, manager or finance (reception asks from the booking's deposit panel).
  const mayAsk = kindsAllowed(me.roles).some((k) => k !== "deposit") && payment?.status === "Confirmed";
  const room = useQuery({
    queryKey: ["refundable", id],
    queryFn: () => refundableFor(id, payment!.amount, payment!.method),
    enabled: mayAsk,
    retry: false,
  });

  const confirm = useMutation({
    mutationFn: () => confirmPayment(id),
    onSuccess: (result) => {
      if (!result.changed) toast.info("This payment was already confirmed", { description: "Nothing was counted twice." });
      else toast.success("Payment confirmed", { description: "It is now counted on the booking's bill." });
      setDone(true);
      qc.invalidateQueries({ queryKey: ["payments"] });
      qc.invalidateQueries({ queryKey: ["reservations"] });
      qc.invalidateQueries({ queryKey: ["overview"] });
    },
    onError: (err: unknown) => toast.error("Could not confirm the payment", { description: friendlyError(err) }),
  });

  return (
    <>
    <PaymentDetailView
      payment={payment}
      loading={q.isPending}
      error={q.isError}
      retry={() => q.refetch()}
      canConfirm={me.roles.some((r) => CONFIRMERS.includes(r))}
      canSeeAudit={me.roles.some((r) => r === "Owner" || r === "Manager")}
      myId={me.id}
      online={online}
      pending={confirm.isPending}
      justConfirmed={done}
      onConfirm={() => once((finish) => confirm.mutate(undefined, { onSettled: finish }))}
      {...(mayAsk && room.data && room.data.left > 0 ? { onAskRefund: () => setRefunding(true) } : {})}
    />
    {refunding && payment && room.data && (
      <RequestRefundDialog
        open
        onClose={() => {
          setRefunding(false);
          room.refetch();
        }}
        guest={payment.guest}
        refundable={room.data}
        roles={me.roles}
      />
    )}
    </>
  );
}

function DetailSkeleton() {
  return (
    <div className="grid gap-5" aria-hidden>
      <Skeleton className="h-40 w-full rounded-2xl" />
      <Skeleton className="h-56 w-full rounded-2xl" />
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[14px] text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-[17px] font-bold break-words">{children}</dd>
    </div>
  );
}

/** Payment detail: the amount first, then who and what for, then what happened to it. Fed with data so it can be previewed. */
export function PaymentDetailView({
  payment: p,
  loading,
  error,
  retry,
  canConfirm,
  canSeeAudit = false,
  myId,
  online = true,
  pending = false,
  justConfirmed = false,
  onConfirm,
  onAskRefund,
  initiallyAsking = false,
}: {
  payment: PaymentRow | undefined;
  loading: boolean;
  error: boolean;
  retry: () => void;
  canConfirm: boolean;
  canSeeAudit?: boolean;
  myId: string;
  online?: boolean;
  pending?: boolean;
  justConfirmed?: boolean;
  onConfirm: () => void;
  /** Shown on a received payment when this person may ask for a refund. Asking moves no money. */
  onAskRefund?: () => void;
  initiallyAsking?: boolean;
}) {
  const [asking, setAsking] = useState(initiallyAsking);

  const back = (
    <Link to="/finance/payments" className="inline-flex min-h-11 items-center gap-2 text-[15px] font-semibold text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-5" aria-hidden /> All payments
    </Link>
  );

  if (error)
    return (
      <div className="grid gap-4">
        {back}
        <ErrorAlert message="Couldn't load this payment." onRetry={retry} />
      </div>
    );
  if (loading)
    return (
      <div className="grid gap-4">
        {back}
        <DetailSkeleton />
      </div>
    );
  if (!p)
    return (
      <div className="grid gap-4">
        {back}
        <EmptyState
          icon={Wallet}
          title="This payment was not found."
          action={
            <Button asChild variant="outline">
              <Link to="/finance/payments">See all payments</Link>
            </Button>
          }
        />
      </div>
    );

  const isPending = p.status !== "Confirmed";
  const mine = Boolean(p.recordedBy) && p.recordedBy === myId;
  const blockedReason = !canConfirm
    ? "Only the owner, a manager or finance can confirm a payment."
    : mine
      ? "You recorded this payment, so a second person has to confirm it. That way no one checks their own entry."
      : !online
        ? OFFLINE_REASON
        : "";
  const afterBalance = p.balance == null ? undefined : p.balance - p.amount;

  return (
    <PageTransition>
      <div className="grid gap-5 pb-10">
        {back}

        <section className="rounded-2xl bg-card p-6 shadow-sm ring-1 ring-border sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-[15px] text-muted-foreground">
                <Wallet className="size-5" strokeWidth={1.9} aria-hidden /> Payment
              </p>
              <h1 className="font-display num mt-1 text-[44px] leading-none font-extrabold tracking-[-0.02em] sm:text-[56px]">
                {formatCedis(p.amount)}
              </h1>
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
                <PaymentStatusPill status={p.status} />
                <MethodTag method={p.method} />
                {p.receiptNo && (
                  <span className="num inline-flex items-center gap-2 text-[15px] font-semibold">
                    <Receipt className="size-5 text-muted-foreground" strokeWidth={1.9} aria-hidden /> Receipt {p.receiptNo}
                  </span>
                )}
              </div>
            </div>

            {isPending && (
              <div className="w-full sm:w-auto sm:max-w-[300px]">
                <Button size="lg" className="w-full" disabled={Boolean(blockedReason) || pending} onClick={() => setAsking(true)}>
                  <ShieldCheck aria-hidden /> Confirm this payment
                </Button>
                {blockedReason ? (
                  <p className="mt-2 flex gap-2 text-[14px] text-muted-foreground">
                    <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
                    {blockedReason}
                  </p>
                ) : (
                  <p className="mt-2 text-[14px] text-muted-foreground">{p.method === "Bank Transfer" ? "Only confirm once you have seen the money on the bank statement." : "Only confirm once you have seen the money arrive."}</p>
                )}
              </div>
            )}
            {!isPending && onAskRefund && (
              <div className="w-full sm:w-auto sm:max-w-[300px]">
                <Button size="lg" variant="outline" className="w-full" onClick={onAskRefund}>
                  <Undo2 aria-hidden /> Ask for a refund
                </Button>
                <p className="mt-2 text-[14px] text-muted-foreground">A second person has to approve it. No money moves when you ask.</p>
              </div>
            )}
            {!isPending && justConfirmed && (
              <p className="flex items-center gap-2 rounded-xl bg-[#e3f4ec] px-4 py-3 text-[15px] font-bold text-[var(--verd)]">
                <CheckCircle2 className="size-5" aria-hidden /> Confirmed just now
              </p>
            )}
          </div>
        </section>

        <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
          <Panel title="What it was for" icon={BedDouble}>
            <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
              <Fact label="Guest">{p.guest}</Fact>
              <Fact label="Room">{p.unitName}</Fact>
              <Fact label="Booking">
                {p.reservationId ? (
                  <Link to="/reservations/$id" params={{ id: p.reservationId }} className="num text-accent underline-offset-4 hover:underline">
                    {shortRef(p.reservationId)}
                  </Link>
                ) : (
                  "Not linked"
                )}
              </Fact>
              <Fact label="Booking still owes">
                {p.balance == null ? "Not known" : <span className="num">{formatCedis(Math.max(p.balance, 0))}</span>}
              </Fact>
              {p.reference !== "N/A" && (
                <Fact label="Reference">
                  <CopyReference value={p.reference} />
                </Fact>
              )}
              {p.payerName && <Fact label="Paid by">{p.payerName}</Fact>}
              {p.paidOn && (
                <Fact label="Paid into the bank">
                  <time className="num">{format(parseISO(p.paidOn), "EEE d MMM yyyy")}</time>
                </Fact>
              )}
              <Fact label="Recorded">
                <time className="num">{format(parseISO(p.at), "EEE d MMM yyyy · HH:mm")}</time>
              </Fact>
            </dl>
            {p.reservationId && (
              <Button asChild variant="outline" size="lg" className="mt-6">
                <Link to="/reservations/$id" params={{ id: p.reservationId }}>
                  Open the booking
                </Link>
              </Button>
            )}
          </Panel>

          <div className="grid gap-5">
            {!isPending && (
              <Panel title="Receipt" icon={Receipt}>
                <ReceiptActions paymentId={p.id} />
              </Panel>
            )}
            <Panel title="What happened" icon={History}>
              <PaymentTimeline events={p.events} />
            </Panel>
            {canSeeAudit && (
              <Button asChild variant="ghost" size="lg" className="h-auto justify-start py-3 text-left whitespace-normal">
                <Link to="/audit">
                  <Lock aria-hidden /> Posted amounts cannot be edited. See the audit log
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>

      <Dialog open={asking && isPending} onOpenChange={(o) => !o && !pending && setAsking(false)}>
        <DialogContent className="max-h-[94dvh] gap-0 overflow-y-auto p-0 sm:max-w-[480px]">
          <DialogHeader className="px-6 pt-6">
            <DialogTitle className="font-display text-[22px] font-bold">Confirm this payment?</DialogTitle>
            <DialogDescription>It is counted on the booking's bill straight away and cannot be undone here.</DialogDescription>
          </DialogHeader>

          {/* The read-back: the amount is the first thing the eye lands on */}
          <div className="surface-brand mx-6 mt-5 rounded-xl px-5 py-4">
            <span className="flex items-center gap-1.5 text-[13.5px] font-semibold text-muted-foreground">
              <Wallet className="size-4 shrink-0" aria-hidden />
              Money received
            </span>
            <span className="font-display num block text-[40px] leading-tight font-extrabold tracking-[-0.02em]">{formatCedis(p.amount)}</span>
          </div>
          <dl className="mx-6 mt-3 grid grid-cols-[auto_1fr] text-[15px]">
            <dt className="py-2.5 pr-5 text-muted-foreground">Guest</dt>
            <dd className="py-2.5 font-bold">{p.guest}</dd>
            <dt className="border-t border-border py-2.5 pr-5 text-muted-foreground">Room</dt>
            <dd className="border-t border-border py-2.5 font-bold">{p.unitName}</dd>
            <dt className="border-t border-border py-2.5 pr-5 text-muted-foreground">Paid with</dt>
            <dd className="border-t border-border py-2.5 font-bold">
              <MethodTag method={p.method} className="text-[15px] font-bold" />
            </dd>
            {afterBalance !== undefined && (
              <>
                <dt className="border-t border-border py-2.5 pr-5 text-muted-foreground">Bill after</dt>
                <dd className="num border-t border-border py-2.5 font-bold">
                  {afterBalance < 0 ? `${formatCedis(-afterBalance)} credit` : afterBalance === 0 ? "Nothing owed" : `${formatCedis(afterBalance)} still owed`}
                </dd>
              </>
            )}
          </dl>

          <div className="grid grid-cols-[1fr_1.6fr] gap-2.5 p-6">
            <Button type="button" size="lg" variant="outline" disabled={pending} onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <Button type="button" size="lg" disabled={pending || !online} onClick={onConfirm}>
              <TextSwap>{!online ? "No internet" : pending ? "Confirming…" : `Confirm ${formatCedis(p.amount)} received`}</TextSwap>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </PageTransition>
  );
}
