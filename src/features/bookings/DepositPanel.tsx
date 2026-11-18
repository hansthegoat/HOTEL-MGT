import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Banknote, CircleCheck, Clock, Info, Send, Undo2, type LucideIcon } from "lucide-react";
import { Panel } from "@/components/dashboard/Dashboard";
import { Button } from "@/components/ui/button";
import { TextSwap } from "@/components/motion/TextSwap";
import { cn, formatCedis } from "@/lib/utils";
import { isPaystackNotConnected, paymentError, startPaystackPayment, type PaystackStart } from "@/lib/api/payments";
import { PAYSTACK_NOT_SWITCHED_ON_MESSAGE } from "@/lib/api/paystack-map";
import { PaystackPayment } from "@/features/payments/PaystackPayment";
import { getStaff } from "@/lib/auth";
import { getBookingRefunds, getRefundableForBooking } from "@/lib/api/refunds";
import { RequestRefundDialog } from "@/features/refunds/RequestRefundDialog";
import { RefundStatusPill } from "@/features/refunds/RefundStatusPill";
import { kindsAllowed } from "@/features/refunds/rules";
import type { Role } from "@/lib/operations";
import { deadlineWord, depositLine, timeLeft, type DepositInfo, type DepositTone } from "./deposit";

const TONE: Record<DepositTone, { icon: LucideIcon; cls: string }> = {
  wait: { icon: Clock, cls: "bg-[#fbf0dc] text-[var(--ochre-ink)]" },
  good: { icon: CircleCheck, cls: "bg-[#e3f4ec] text-[var(--verd)]" },
  bad: { icon: Undo2, cls: "bg-[#fbe6e6] text-[var(--danger)]" },
  quiet: { icon: Info, cls: "bg-hover text-muted-foreground" },
};

const WORDS: Record<string, string> = {
  waiting: "The room is held until the deposit is paid or the deadline passes. Then it is released for other guests.",
  paid: "The first night is paid. It comes off the bill as the nights are charged.",
  refund_due: "This deposit is owed back to the guest. Refunds need a second person to approve them.",
  kept: "The guest cancelled too late (or did not arrive), so the deposit is kept.",
  released: "No deposit came within 24 hours, so the room was released.",
  refunded: "The deposit was given back to the guest.",
};

function myRoles(): Role[] {
  try {
    return getStaff().roles;
  } catch {
    return [];
  }
}

/**
 * Where the deposit refund stands, and (when none has been asked for) a button to ask. Reception can ask; a second person
 * approves. Shows nothing at all when refunds are not switched on yet.
 */
function DepositRefund({ reservationId, guest, due, roles }: { reservationId: string; guest: string; due: number | null; roles: readonly Role[] }) {
  const [asking, setAsking] = useState(false);
  const refunds = useQuery({ queryKey: ["refunds", "booking", reservationId], queryFn: () => getBookingRefunds(reservationId), retry: false });
  const live = (refunds.data ?? []).find((r) => r.kind === "deposit" && r.status !== "rejected" && r.status !== "failed");
  const mayAsk = kindsAllowed(roles).includes("deposit");
  const seesList = roles.some((r) => r === "Owner" || r === "Manager" || r === "Finance/Admin");
  const refundable = useQuery({
    queryKey: ["refundable", "booking", reservationId],
    queryFn: () => getRefundableForBooking(reservationId),
    enabled: mayAsk && !live && refunds.isSuccess,
    retry: false,
  });

  if (live) {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border p-4">
        <RefundStatusPill status={live.status} />
        <span className="num text-[15px] font-bold">{formatCedis(live.amount)}</span>
        <span className="text-[14px] text-muted-foreground">
          {live.status === "requested" ? "Waiting for the owner or a manager to approve it." : live.status === "approved" ? "Approved. It will be sent back to the guest." : live.status === "sent" ? "On its way to the guest." : "Given back to the guest."}
        </span>
        {seesList && (
          <Link to="/finance/refunds" className="ml-auto text-[14.5px] font-semibold text-accent underline-offset-4 hover:underline">
            Open refunds
          </Link>
        )}
      </div>
    );
  }
  if (!mayAsk || !refundable.data || refundable.data.left <= 0) return null;
  return (
    <div className="mt-4 grid sm:flex [&>*]:w-full sm:[&>*]:w-auto">
      <Button size="lg" onClick={() => setAsking(true)}>
        <Undo2 aria-hidden /> Ask for the refund
      </Button>
      {asking && (
        <RequestRefundDialog
          open
          onClose={() => {
            setAsking(false);
            refunds.refetch();
          }}
          guest={guest}
          refundable={refundable.data}
          roles={roles}
          defaultKind="deposit"
          {...(due != null ? { defaultAmount: due } : {})}
          defaultReason="Cancelled 48 hours or more before arrival"
        />
      )}
    </div>
  );
}

/**
 * The deposit for an advance booking: how much, by when, where it stands, and (while waiting) a button to send the
 * guest a Paystack payment link (QR code, link and a message to send). The panel then watches the payment: the deposit
 * is marked paid by the database only after Paystack confirms it, never from here.
 */
export function DepositPanel({
  reservationId,
  guest = "the guest",
  deposit,
  canSend,
  now = new Date(),
}: {
  reservationId: string;
  guest?: string;
  deposit: DepositInfo;
  canSend: boolean;
  now?: Date;
}) {
  const line = depositLine(deposit);
  const requestId = useRef(crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string>();
  const [started, setStarted] = useState<PaystackStart>();
  const [hidden, setHidden] = useState(false);
  if (!line) return null;
  const tone = TONE[line.tone];
  const Icon = tone.icon;
  const waiting = deposit.status === "waiting";

  const send = async () => {
    if (started) return setHidden(false);
    if (busy || deposit.due == null) return;
    setBusy(true);
    setNote(undefined);
    try {
      const r = await startPaystackPayment({ reservationId, amount: deposit.due, method: "card", purpose: "deposit", requestId: requestId.current });
      setStarted(r);
      setHidden(false);
    } catch (e) {
      setNote(isPaystackNotConnected(e) ? `${PAYSTACK_NOT_SWITCHED_ON_MESSAGE} The booking stays held until the deadline.` : paymentError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Deposit" icon={Banknote}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[15px] font-bold", tone.cls)}>
          <Icon className="size-4.5" strokeWidth={2.2} aria-hidden />
          {line.label}
        </span>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4">
        <div>
          <dt className="text-[14px] text-muted-foreground">Amount (first night)</dt>
          <dd className="font-display num mt-0.5 text-[26px] leading-tight font-extrabold tracking-[-0.01em]">
            {deposit.due != null ? formatCedis(deposit.due) : "—"}
          </dd>
        </div>
        {deposit.dueBy && (
          <div>
            <dt className="text-[14px] text-muted-foreground">{waiting ? "Pay by" : "Was due by"}</dt>
            <dd className="num mt-0.5 text-[17px] font-bold">{deadlineWord(deposit.dueBy)}</dd>
          </div>
        )}
      </dl>
      {waiting && deposit.dueBy && <p className="mt-3 text-[15px] font-semibold text-[var(--ochre-ink)]">{timeLeft(deposit.dueBy, now)}</p>}
      <p className="mt-2 text-[14px] text-muted-foreground">{WORDS[deposit.status]}</p>

      {waiting && canSend && started && !hidden && (
        <div className="mt-4 rounded-xl border border-border p-4">
          <PaystackPayment
            start={started}
            guest={guest}
            onGiveUp={() => setHidden(true)}
            onTryAgain={() => {
              requestId.current = crypto.randomUUID();
              setStarted(undefined);
              setHidden(false);
            }}
          />
        </div>
      )}
      {waiting && canSend && (!started || hidden) && (
        <div className="mt-4 grid sm:flex [&>*]:w-full sm:[&>*]:w-auto">
          <Button size="lg" onClick={send} disabled={busy || deposit.due == null}>
            <Send aria-hidden /> <TextSwap>{busy ? "Sending…" : started ? "Show payment link" : "Send payment link"}</TextSwap>
          </Button>
        </div>
      )}
      {(deposit.status === "refund_due" || deposit.status === "refunded") && (
        <DepositRefund reservationId={reservationId} guest={guest} due={deposit.due} roles={myRoles()} />
      )}
      {note && (
        <p role="status" className="mt-3 flex items-start gap-2 rounded-xl bg-hover px-4 py-3 text-[14.5px] font-semibold">
          <Info className="mt-0.5 size-4.5 shrink-0 text-muted-foreground" aria-hidden />
          {note}
        </p>
      )}
    </Panel>
  );
}
