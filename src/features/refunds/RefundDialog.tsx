import { useState, type ReactNode } from "react";
import { format, parseISO } from "date-fns";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Landmark, Lock, Send, ThumbsDown, Undo2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TextSwap } from "@/components/motion/TextSwap";
import { MethodTag } from "@/components/finance/Primitives";
import { useOnline, OFFLINE_REASON } from "@/hooks/use-online";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { decideRefund, recordBankRefundPaid, refundError, sendRefundThroughPaystack, type RefundRow } from "@/lib/api/refunds";
import type { Role } from "@/lib/operations";
import { cn, formatCedis } from "@/lib/utils";
import { KIND_WORDS, canSend, readBack, whyCannotDecide, whyCannotRecordBank } from "./rules";
import { RefundStatusPill } from "./RefundStatusPill";
import { ReceiptActions } from "@/features/receipts/ReceiptActions";

type Mode = "look" | "approve" | "reject" | "send" | "bank";

const FIELD =
  "h-12 w-full min-w-0 rounded-xl border border-input bg-card px-4 text-[16px] font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground/60 focus-visible:border-[var(--verd)] focus-visible:ring-3 focus-visible:ring-[var(--verd)]/25";

function Row({ label, children, first }: { label: string; children: ReactNode; first?: boolean }) {
  return (
    <>
      <dt className={cn("py-2.5 pr-5 text-muted-foreground", !first && "border-t border-border")}>{label}</dt>
      <dd className={cn("py-2.5 font-bold break-words", !first && "border-t border-border")}>{children}</dd>
    </>
  );
}

const when = (iso: string | null) => {
  if (!iso) return "";
  try {
    return format(parseISO(iso), "d MMM · HH:mm");
  } catch {
    return "";
  }
};

/**
 * One refund: what it is, who asked, and the next step for this person. Every step that moves or decides money is read back
 * first. A button that is off says why in words, right under it.
 */
export function RefundDialog({
  refund: r,
  viewer,
  onClose,
  initialMode = "look",
}: {
  refund: RefundRow | null;
  viewer: { id: string; roles: readonly Role[] };
  onClose: () => void;
  initialMode?: Mode;
}) {
  const qc = useQueryClient();
  const online = useOnline();
  const once = useSingleFlight();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [note, setNote] = useState("");
  const [bankRef, setBankRef] = useState("");

  const after = () => {
    for (const key of ["refunds", "payments", "reservations", "attention", "overview"]) qc.invalidateQueries({ queryKey: [key] });
  };
  const fail = (title: string) => (err: unknown) => toast.error(title, { description: refundError(err) });

  const decide = useMutation({
    mutationFn: (approve: boolean) => decideRefund(r!.id, approve, approve ? undefined : note),
    onSuccess: (res, approve) => {
      toast.success(approve ? "Refund approved" : "Refund turned down", {
        description: approve ? "No money has moved yet. Send it next." : "The guest's money stays where it is.",
      });
      if (!res.changed) toast.info("This refund was already decided", { description: "Nothing was changed twice." });
      after();
      onClose();
    },
    onError: fail("Could not save your decision"),
  });
  const send = useMutation({
    mutationFn: () => sendRefundThroughPaystack(r!.id),
    onSuccess: () => {
      toast.success("Refund sent to Paystack", { description: "It shows as Done when Paystack confirms it went through." });
      after();
      onClose();
    },
    onError: fail("Could not send the refund"),
  });
  const bank = useMutation({
    mutationFn: () => recordBankRefundPaid(r!.id, bankRef),
    onSuccess: () => {
      toast.success("Bank refund recorded", { description: "The booking's bill has been updated." });
      after();
      onClose();
    },
    onError: fail("Could not record the bank refund"),
  });
  const busy = decide.isPending || send.isPending || bank.isPending;

  if (!r) return null;
  const amount = formatCedis(r.amount);
  const approveWhy = whyCannotDecide(r, viewer, "approve");
  const rejectWhy = whyCannotDecide(r, viewer, "reject");
  const bankWhy = whyCannotRecordBank(r.approvedBy, viewer);
  const sendWhy = !canSend(viewer.roles) ? "Only the owner or a manager can send a refund." : "";
  const line = readBack(r, amount);
  const needsApproval = r.status === "requested";
  const toSend = (r.status === "approved" || r.status === "failed") && r.route === "paystack";
  const toRecord = (r.status === "approved" || r.status === "failed") && r.route === "bank";
  const noteOk = note.trim().length >= 3;
  const refOk = bankRef.trim().length > 0 && bankRef.trim().length <= 60;

  const Off = ({ why }: { why: string }) =>
    why ? (
      <p className="mt-2 flex gap-2 text-[14px] text-muted-foreground">
        <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
        {why}
      </p>
    ) : null;

  const back = (
    <Button type="button" size="lg" variant="outline" disabled={busy} onClick={() => setMode("look")}>
      Back
    </Button>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[94dvh] gap-0 overflow-y-auto p-0 sm:max-w-[500px]">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle className="font-display text-[22px] font-bold">
            {mode === "approve" ? "Approve this refund?" : mode === "reject" ? "Turn this refund down?" : mode === "send" ? "Send this refund?" : mode === "bank" ? "Record the bank refund" : "Refund"}
          </DialogTitle>
          <DialogDescription>
            {mode === "approve"
              ? "Approving does not move any money. It lets the refund be sent."
              : mode === "send"
                ? "Paystack sends the money back to the guest. This cannot be undone here."
                : mode === "bank"
                  ? "Only record this after you have paid it from the bank."
                  : mode === "reject"
                    ? "The guest's money stays where it is."
                    : `${KIND_WORDS[r.kind]} · asked for ${when(r.createdAt)}`}
          </DialogDescription>
        </DialogHeader>

        <div className="surface-brand mx-6 mt-5 rounded-xl px-5 py-4">
          <span className="flex items-center gap-1.5 text-[13.5px] font-semibold text-muted-foreground">
            <Undo2 className="size-4 shrink-0" aria-hidden />
            Money going back
          </span>
          <span className="font-display num block text-[40px] leading-tight font-extrabold tracking-[-0.02em]">{amount}</span>
          <span className="mt-2 inline-block">
            <RefundStatusPill status={r.status} />
          </span>
        </div>

        {mode === "look" && (
          <dl className="mx-6 mt-3 grid grid-cols-[auto_1fr] text-[15px]">
            <Row first label="Guest">
              {r.guest}
            </Row>
            <Row label="Room">{r.unitName}</Row>
            <Row label="Paid originally">
              <span className="num">{formatCedis(r.paymentAmount)}</span> <MethodTag method={r.paymentMethod} className="ml-1 text-[15px] font-bold" />
            </Row>
            {(r.receiptNo || r.paymentReference) && <Row label="Receipt">{r.receiptNo || r.paymentReference}</Row>}
            <Row label="Why">{r.reason}</Row>
            <Row label="Asked for by">{r.requestedByName}</Row>
            {r.decidedAt && (
              <Row label={r.status === "rejected" ? "Turned down by" : "Approved by"}>
                {r.approvedByName || "A manager"} <span className="num text-[13px] font-medium text-muted-foreground">· {when(r.decidedAt)}</span>
              </Row>
            )}
            {r.decisionNote && <Row label="Their note">{r.decisionNote}</Row>}
            {r.bankReference && <Row label="Bank reference">{r.bankReference}</Row>}
            {r.status === "failed" && r.failureReason && <Row label="What went wrong">{r.failureReason}</Row>}
          </dl>
        )}

        {(mode === "approve" || mode === "send") && (
          <p className="mx-6 mt-4 rounded-xl bg-hover px-4 py-3 text-[17px] leading-snug font-bold" aria-live="polite">
            {line}
          </p>
        )}
        {mode === "reject" && (
          <div className="mx-6 mt-4 grid gap-2">
            <label htmlFor="refund-note" className="text-[15px] font-bold">
              Why are you turning it down?
            </label>
            <textarea
              id="refund-note"
              rows={3}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-xl border border-input bg-card px-4 py-3 text-[16px] outline-none focus-visible:border-[var(--verd)] focus-visible:ring-3 focus-visible:ring-[var(--verd)]/25"
              placeholder="For example: the guest was charged only once"
            />
          </div>
        )}
        {mode === "bank" && (
          <div className="mx-6 mt-4 grid gap-2">
            <p className="text-[17px] leading-snug font-bold">{`Pay ${amount} to ${r.guest}${r.payerName ? ` (${r.payerName})` : ""} from the bank, then write the bank reference here.`}</p>
            <label htmlFor="refund-bankref" className="text-[15px] font-bold">
              Bank reference of the payment you made
            </label>
            <input
              id="refund-bankref"
              className={FIELD}
              maxLength={60}
              value={bankRef}
              onChange={(e) => setBankRef(e.target.value)}
              placeholder="From the bank slip or statement"
              autoComplete="off"
            />
          </div>
        )}

        <div className="p-6">
          {mode === "look" && (
            <div className="grid gap-4">
              {needsApproval && (
                <div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <Button size="lg" disabled={Boolean(approveWhy) || !online} onClick={() => setMode("approve")}>
                      <Check aria-hidden /> Approve
                    </Button>
                    <Button size="lg" variant="outline" disabled={Boolean(rejectWhy) || !online} onClick={() => setMode("reject")}>
                      <ThumbsDown aria-hidden /> Turn down
                    </Button>
                  </div>
                  <Off why={approveWhy || rejectWhy || (!online ? OFFLINE_REASON : "")} />
                  {!approveWhy && !rejectWhy && <p className="mt-2 text-[14px] text-muted-foreground">Check the reason and the amount before you decide.</p>}
                  {approveWhy && !rejectWhy && <p className="mt-1 text-[14px] text-muted-foreground">You can still turn it down.</p>}
                </div>
              )}
              {toSend && (
                <div>
                  <Button size="lg" className="w-full" disabled={Boolean(sendWhy) || !online} onClick={() => setMode("send")}>
                    <Send aria-hidden /> {r.status === "failed" ? "Try sending again through Paystack" : "Send refund through Paystack"}
                  </Button>
                  <Off why={sendWhy || (!online ? OFFLINE_REASON : "")} />
                </div>
              )}
              {toRecord && (
                <div>
                  <Button size="lg" className="w-full" disabled={Boolean(bankWhy) || !online} onClick={() => setMode("bank")}>
                    <Landmark aria-hidden /> Record bank refund paid
                  </Button>
                  <Off why={bankWhy || (!online ? OFFLINE_REASON : "")} />
                  {!bankWhy && <p className="mt-2 text-[14px] text-muted-foreground">This guest paid by bank transfer, so Finance pays it back from the bank.</p>}
                </div>
              )}
              {r.status === "completed" && <ReceiptActions refundId={r.id} />}
              {r.status === "sent" && (
                <p className="flex items-start gap-2 rounded-xl bg-hover px-4 py-3 text-[14.5px] font-semibold">
                  <Wallet className="mt-0.5 size-4.5 shrink-0 text-muted-foreground" aria-hidden />
                  Paystack has it. It shows as Done when Paystack confirms the money went back.
                </p>
              )}
              <Button type="button" size="lg" variant="outline" onClick={onClose}>
                Close
              </Button>
            </div>
          )}

          {mode === "approve" && (
            <div className="grid grid-cols-[1fr_1.6fr] gap-2.5">
              {back}
              <Button size="lg" disabled={busy || !online} onClick={() => once((done) => decide.mutate(true, { onSettled: done }))}>
                <TextSwap>{!online ? "No internet" : decide.isPending ? "Approving…" : `Approve ${amount}`}</TextSwap>
              </Button>
            </div>
          )}
          {mode === "reject" && (
            <div className="grid grid-cols-[1fr_1.6fr] gap-2.5">
              {back}
              <Button size="lg" variant="destructive" disabled={busy || !online || !noteOk} onClick={() => once((done) => decide.mutate(false, { onSettled: done }))}>
                <TextSwap>{decide.isPending ? "Saving…" : "Turn this refund down"}</TextSwap>
              </Button>
            </div>
          )}
          {mode === "send" && (
            <div className="grid grid-cols-[1fr_1.6fr] gap-2.5">
              {back}
              <Button size="lg" disabled={busy || !online} onClick={() => once((done) => send.mutate(undefined, { onSettled: done }))}>
                <TextSwap>{!online ? "No internet" : send.isPending ? "Sending…" : `Send ${amount}`}</TextSwap>
              </Button>
            </div>
          )}
          {mode === "bank" && (
            <div className="grid grid-cols-[1fr_1.6fr] gap-2.5">
              {back}
              <Button size="lg" disabled={busy || !online || !refOk} onClick={() => once((done) => bank.mutate(undefined, { onSettled: done }))}>
                <TextSwap>{!online ? "No internet" : bank.isPending ? "Recording…" : `Yes, I paid ${amount}`}</TextSwap>
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
