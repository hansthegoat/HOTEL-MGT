import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn, formatCurrency } from "@/lib/utils";
import { TextSwap } from "@/components/motion/TextSwap";
import { balanceReasons, type BalanceReason } from "@/lib/api/reservations";

/** Asks why a guest is leaving with an unpaid balance before checkout proceeds. */
export function CheckoutBalanceDialog({
  open,
  guest,
  owed,
  pending,
  offline = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  guest: string;
  owed: number;
  pending: boolean;
  offline?: boolean;
  onCancel: () => void;
  onConfirm: (reason: BalanceReason, note: string) => void;
}) {
  const [reason, setReason] = useState<BalanceReason>();
  const [note, setNote] = useState("");
  const noteRequired = reason === "other";
  const valid = Boolean(reason) && (!noteRequired || note.trim().length >= 5);

  const close = () => {
    if (pending) return;
    setReason(undefined);
    setNote("");
    onCancel();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="rounded-xl">
        <DialogHeader>
          <DialogTitle>Check out with balance due?</DialogTitle>
          <DialogDescription>
            The room is released to housekeeping and the balance stays open in Finance.
          </DialogDescription>
        </DialogHeader>

        {/* The read-back: the amount is the first thing the eye lands on */}
        <div className="rounded-lg border border-warning/30 bg-warning/[0.06] px-4 py-4 text-center">
          <p className="flex items-center justify-center gap-1.5 text-[14px] font-semibold text-warning">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            Still owed
          </p>
          <p className="num mt-1 text-[36px] leading-tight font-bold">{formatCurrency(owed)}</p>
          <p className="mt-1 font-serif text-[19px] font-semibold">{guest}</p>
        </div>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (reason && valid && !pending && !offline) onConfirm(reason, note.trim());
          }}
        >
          <fieldset className="space-y-2">
            <legend className="mb-2 text-[13px] font-medium">Reason</legend>
            {balanceReasons.map((r) => (
              <label
                key={r.value}
                className={cn(
                  "flex min-h-12 cursor-pointer items-center gap-3 rounded-md border border-border px-3 py-2 transition-[border-color,background-color,transform] duration-150 ease-out active:scale-[0.99] hover:border-foreground/20",
                  reason === r.value && "border-accent bg-accent/[0.04]",
                )}
              >
                <input
                  type="radio"
                  className="size-[18px] shrink-0 accent-[var(--brand-green-ink)]"
                  name="balance-reason"
                  value={r.value}
                  checked={reason === r.value}
                  onChange={() => setReason(r.value)}
                />
                <span>
                  <span className="block text-[15px] font-semibold">{r.label}</span>
                  <span className="block text-[13px] text-muted-foreground">{r.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <div>
            <label htmlFor="balance-note" className="mb-1.5 block text-[13px] font-medium">
              Note {noteRequired ? "" : <span className="font-normal text-muted-foreground">(optional)</span>}
            </label>
            <Textarea
              id="balance-note"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                noteRequired ? "Explain why the balance is left open" : "e.g. invoice to Acme Ltd, ref 1042"
              }
            />
            {noteRequired && note.trim().length < 5 && (
              <p className="mt-1 text-xs text-muted-foreground">At least 5 characters</p>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={!valid || pending || offline}>
              <TextSwap>{offline ? "No internet" : pending ? "Checking out…" : "Check out with balance"}</TextSwap>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
