import { useState } from "react";
import { AlertTriangle, Banknote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn, formatCurrency } from "@/lib/utils";
import { TextSwap } from "@/components/motion/TextSwap";
import { RoomOpening } from "@/components/shared/RoomOpening";
import { balanceReasons, type BalanceReason } from "@/lib/api/reservations";

/** Asks why a guest is leaving with an unpaid balance before checkout proceeds. */
export function CheckoutBalanceDialog({
  open,
  guest,
  room,
  owed,
  pending,
  offline = false,
  onCancel,
  onConfirm,
  onTakePayment,
  bill,
}: {
  open: boolean;
  guest: string;
  room?: string | undefined;
  owed: number;
  pending: boolean;
  offline?: boolean;
  onCancel: () => void;
  onConfirm: (reason: BalanceReason, note: string) => void;
  /** Opens the Take payment dialog; when given, paying now is offered before the reason rows. */
  onTakePayment?: () => void;
  /** The bill in short (room nights and extras), shown under the amount owed. */
  bill?: React.ReactNode;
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
      <DialogContent className="max-h-[94dvh] gap-0 overflow-y-auto p-0 sm:max-w-[480px]">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle className="font-display text-[22px] font-bold">Check out with balance due?</DialogTitle>
          <DialogDescription>The room is released to housekeeping and the balance stays open in Finance.</DialogDescription>
        </DialogHeader>

        {/* The read-back: the amount is the first thing the eye lands on */}
        <div className="surface-brand mx-6 mt-5 flex items-center gap-4 rounded-xl px-5 py-4">
          <RoomOpening state="guest" size={52} />
          <div className="min-w-0">
            <span className="flex items-center gap-1.5 text-[13.5px] font-semibold text-muted-foreground">
              <AlertTriangle className="size-4 shrink-0" aria-hidden />
              Still owed
            </span>
            <span className="font-display num block text-[40px] leading-tight font-extrabold tracking-[-0.02em]">
              {formatCurrency(owed)}
            </span>
          </div>
        </div>
        <dl className="mx-6 mt-3 grid grid-cols-[auto_1fr] text-[15px]">
          <dt className="py-2.5 pr-5 text-muted-foreground">Guest</dt>
          <dd className="py-2.5 font-bold">{guest}</dd>
          {room && (
            <>
              <dt className="border-t border-border py-2.5 pr-5 text-muted-foreground">Room</dt>
              <dd className="border-t border-border py-2.5 font-bold">{room}</dd>
            </>
          )}
        </dl>

        {bill && <div className="mx-6 mt-3">{bill}</div>}

        {onTakePayment && (
          <div className="mx-6 mt-4">
            <Button type="button" size="lg" className="w-full" onClick={onTakePayment} disabled={pending}>
              <Banknote aria-hidden /> Take payment now
            </Button>
            <p className="mt-2 text-center text-[13.5px] text-muted-foreground">Or leave it open and say why:</p>
          </div>
        )}

        <form
          className={cn("space-y-4 px-6", onTakePayment ? "pt-2" : "pt-4")}
          onSubmit={(e) => {
            e.preventDefault();
            if (reason && valid && !pending && !offline) onConfirm(reason, note.trim());
          }}
        >
          <fieldset className="space-y-2">
            <legend className="mb-2 text-[14px] font-bold">Why is it left open?</legend>
            {balanceReasons.map((r) => (
              <label
                key={r.value}
                className={cn(
                  "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-border bg-card px-4 py-2.5 transition-[border-color,background-color,transform] duration-150 ease-out hover:bg-hover active:scale-[0.99]",
                  reason === r.value && "border-[var(--verd)] bg-[#e3f4ec] hover:bg-[#e3f4ec]",
                )}
              >
                <input
                  type="radio"
                  className="size-5 shrink-0 accent-[var(--verd)]"
                  name="balance-reason"
                  value={r.value}
                  checked={reason === r.value}
                  onChange={() => setReason(r.value)}
                />
                <span>
                  <span className="block text-[15px] font-bold">{r.label}</span>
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
              placeholder={noteRequired ? "Explain why the balance is left open" : "e.g. invoice to Acme Ltd, ref 1042"}
            />
            {noteRequired && note.trim().length < 5 && <p className="mt-1 text-xs text-muted-foreground">At least 5 characters</p>}
          </div>

          <div className="grid grid-cols-[1fr_1.6fr] gap-2.5 pb-6">
            <Button type="button" size="lg" variant="outline" onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" size="lg" disabled={!valid || pending || offline}>
              <TextSwap>{offline ? "No internet" : pending ? "Checking out…" : "Check out with balance"}</TextSwap>
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
