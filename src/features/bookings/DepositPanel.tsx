import { useRef, useState } from "react";
import { Banknote, CircleCheck, Clock, Info, Send, Undo2, type LucideIcon } from "lucide-react";
import { Panel } from "@/components/dashboard/Dashboard";
import { Button } from "@/components/ui/button";
import { TextSwap } from "@/components/motion/TextSwap";
import { cn, formatCedis } from "@/lib/utils";
import { isPaystackNotConnected, paymentError, startPaystackPayment } from "@/lib/api/payments";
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

/**
 * The deposit for an advance booking: how much, by when, where it stands, and (while waiting) a button to send the
 * guest a Paystack payment link. Paystack is not connected yet, so the button says so calmly and records nothing.
 */
export function DepositPanel({
  reservationId,
  deposit,
  canSend,
  now = new Date(),
}: {
  reservationId: string;
  deposit: DepositInfo;
  canSend: boolean;
  now?: Date;
}) {
  const line = depositLine(deposit);
  const requestId = useRef(crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string>();
  if (!line) return null;
  const tone = TONE[line.tone];
  const Icon = tone.icon;
  const waiting = deposit.status === "waiting";

  const send = async () => {
    if (busy || deposit.due == null) return;
    setBusy(true);
    setNote(undefined);
    try {
      await startPaystackPayment({ reservationId, amount: deposit.due, method: "card", requestId: requestId.current });
      // Unreachable until Paystack is connected; never claim a link was sent without it.
    } catch (e) {
      setNote(isPaystackNotConnected(e) ? "Paystack is not connected yet, so no link was sent. The booking stays held until the deadline." : paymentError(e));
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

      {waiting && canSend && (
        <div className="mt-4 grid sm:flex [&>*]:w-full sm:[&>*]:w-auto">
          <Button size="lg" onClick={send} disabled={busy || deposit.due == null}>
            <Send aria-hidden /> <TextSwap>{busy ? "Sending…" : "Send payment link"}</TextSwap>
          </Button>
        </div>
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
