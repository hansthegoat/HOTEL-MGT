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
import { balanceReasons, type BalanceReason } from "@/lib/api/reservations";

/** Asks why a guest is leaving with an unpaid balance before checkout proceeds. */
export function CheckoutBalanceDialog({
  open,
  guest,
  owed,
  pending,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  guest: string;
  owed: number;
  pending: boolean;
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

        <div className="flex items-start gap-3 rounded-md border border-warning/20 bg-warning/10 p-3 text-[13px] text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            {guest} still owes <span className="num font-medium">{formatCurrency(owed)}</span>.
          </span>
        </div>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (reason && valid && !pending) onConfirm(reason, note.trim());
          }}
        >
          <fieldset className="space-y-2">
            <legend className="mb-2 text-[13px] font-medium">Reason</legend>
            {balanceReasons.map((r) => (
              <label
                key={r.value}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-border px-3 py-2",
                  reason === r.value && "border-accent bg-accent/[0.04]",
                )}
              >
                <input
                  type="radio"
                  name="balance-reason"
                  value={r.value}
                  checked={reason === r.value}
                  onChange={() => setReason(r.value)}
                />
                <span>
                  {r.label}
                  <span className="ml-2 text-xs text-muted-foreground">{r.hint}</span>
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
            <Button type="submit" disabled={!valid || pending}>
              {pending ? "Checking out…" : "Check out with balance"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
