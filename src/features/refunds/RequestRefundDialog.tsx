import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TextSwap } from "@/components/motion/TextSwap";
import { useOnline } from "@/hooks/use-online";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { cleanAmountInput } from "@/features/payments/amount";
import { refundError, requestRefund, type Refundable } from "@/lib/api/refunds";
import type { Role } from "@/lib/operations";
import { cn, formatCedis } from "@/lib/utils";
import { KIND_WORDS, checkRefundAmount, checkRefundReason, kindsAllowed, type RefundKind } from "./rules";

const FIELD =
  "h-12 w-full min-w-0 rounded-xl border border-input bg-card px-4 text-[16px] font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground/60 focus-visible:border-[var(--verd)] focus-visible:ring-3 focus-visible:ring-[var(--verd)]/25 aria-[invalid=true]:border-[var(--danger)]";

/**
 * Ask for a refund. Asking moves no money: a second person (owner or manager) still has to approve it, and never the person
 * who asked or who took the original payment. Reception can ask for deposit refunds only.
 */
export function RequestRefundDialog({
  open,
  onClose,
  guest,
  refundable,
  roles,
  defaultKind,
  defaultAmount,
  defaultReason = "",
}: {
  open: boolean;
  onClose: () => void;
  guest: string;
  refundable: Refundable;
  roles: readonly Role[];
  defaultKind?: RefundKind;
  defaultAmount?: number;
  defaultReason?: string;
}) {
  const qc = useQueryClient();
  const online = useOnline();
  const once = useSingleFlight();
  const kinds = kindsAllowed(roles);
  const [kind, setKind] = useState<RefundKind>(defaultKind && kinds.includes(defaultKind) ? defaultKind : (kinds[0] ?? "other"));
  const [text, setText] = useState(defaultAmount != null ? String(Math.min(defaultAmount, refundable.left)) : "");
  const [reason, setReason] = useState(defaultReason);
  const [touched, setTouched] = useState(false);
  const requestId = useRef(crypto.randomUUID());

  const amountCheck = checkRefundAmount(text, refundable.left);
  const reasonCheck = checkRefundReason(reason);
  const ok = amountCheck.ok && reasonCheck.ok && kinds.length > 0;

  const ask = useMutation({
    mutationFn: () => {
      if (!amountCheck.ok || !reasonCheck.ok) throw new Error("Check the amount and the reason.");
      return requestRefund({ paymentId: refundable.paymentId, amount: amountCheck.value, kind, reason: reasonCheck.value, requestId: requestId.current });
    },
    onSuccess: (r) => {
      toast.success(r.changed ? "Refund asked for" : "This refund was already asked for", {
        description: "An owner or manager will approve or turn it down. No money has moved.",
      });
      for (const key of ["refunds", "attention", "reservations"]) qc.invalidateQueries({ queryKey: [key] });
      onClose();
    },
    onError: (err: unknown) => toast.error("Could not ask for the refund", { description: refundError(err) }),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !ask.isPending && onClose()}>
      <DialogContent className="max-h-[94dvh] gap-0 overflow-y-auto p-0 sm:max-w-[480px]">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle className="font-display text-[22px] font-bold">Ask for a refund</DialogTitle>
          <DialogDescription>
            For {guest}. A second person has to approve it. The most that can go back is {formatCedis(refundable.left)}.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-5 px-6 pt-5">
          {kinds.length > 1 && (
            <div role="radiogroup" aria-label="What is the refund for" className="grid gap-2 sm:grid-cols-2">
              {kinds.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={kind === k}
                  onClick={() => setKind(k)}
                  className={cn(
                    "min-h-12 cursor-pointer rounded-xl border px-3 text-[14.5px] font-bold transition-[background-color,border-color,transform] duration-150 active:scale-[0.97]",
                    kind === k ? "border-[var(--verd)] bg-[#e3f4ec] text-[var(--verd)]" : "border-border bg-card hover:bg-hover",
                  )}
                >
                  {KIND_WORDS[k]}
                </button>
              ))}
            </div>
          )}
          <div className="grid gap-2">
            <label htmlFor="refund-amount" className="text-[15px] font-bold">
              Amount to give back
            </label>
            <input
              id="refund-amount"
              inputMode="decimal"
              className={FIELD}
              value={text}
              aria-invalid={touched && !amountCheck.ok}
              onChange={(e) => setText(cleanAmountInput(e.target.value))}
              onBlur={() => setTouched(true)}
              placeholder="0"
              autoComplete="off"
            />
            {touched && !amountCheck.ok && <p className="text-[14px] font-semibold text-[var(--danger)]">{amountCheck.message}</p>}
          </div>
          <div className="grid gap-2">
            <label htmlFor="refund-reason" className="text-[15px] font-bold">
              Why is the money going back?
            </label>
            <textarea
              id="refund-reason"
              rows={3}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              onBlur={() => setTouched(true)}
              className="w-full rounded-xl border border-input bg-card px-4 py-3 text-[16px] outline-none focus-visible:border-[var(--verd)] focus-visible:ring-3 focus-visible:ring-[var(--verd)]/25"
              placeholder="For example: cancelled 5 days before arrival"
            />
            {touched && !reasonCheck.ok && <p className="text-[14px] font-semibold text-[var(--danger)]">{reasonCheck.message}</p>}
          </div>
        </div>

        <div className="grid grid-cols-[1fr_1.6fr] gap-2.5 p-6">
          <Button type="button" size="lg" variant="outline" disabled={ask.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            size="lg"
            disabled={ask.isPending || !online || (touched && !ok)}
            onClick={() => {
              setTouched(true);
              if (!ok) return;
              once((done) => ask.mutate(undefined, { onSettled: done }));
            }}
          >
            <Undo2 aria-hidden /> <TextSwap>{!online ? "No internet" : ask.isPending ? "Asking…" : "Ask for this refund"}</TextSwap>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
