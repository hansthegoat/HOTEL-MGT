import { useEffect, useState } from "react";
import { Ban, TriangleAlert, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TextSwap } from "@/components/motion/TextSwap";
import { useShake } from "@/components/motion/useShake";
import { cn, formatCedis } from "@/lib/utils";
import { format, parseISO } from "date-fns";
import { nightsBetween, nightsWord } from "./status";

export type BookingActionKind = "cancel" | "no_show";

const COPY = {
  cancel: {
    title: "Cancel this booking?",
    description: "The room is freed for other guests. This cannot be undone.",
    legend: "Why is it being cancelled?",
    confirm: "Cancel booking",
    pending: "Cancelling…",
    keep: "Keep booking",
    icon: Ban,
    reasons: [
      { value: "Guest asked to cancel", hint: "They called or messaged us" },
      { value: "Booked by mistake", hint: "Wrong guest, room or dates" },
      { value: "Guest did not pay", hint: "Payment was promised but never came" },
      { value: "Room not available", hint: "A problem on our side" },
      { value: "Other", hint: "Explain in the note" },
    ],
  },
  no_show: {
    title: "Mark as no-show?",
    description: "The guest did not arrive. The room is freed. This cannot be undone.",
    legend: "What happened?",
    confirm: "Mark no-show",
    pending: "Saving…",
    keep: "Not yet",
    icon: UserX,
    reasons: [
      { value: "Did not arrive, no call", hint: "We heard nothing from the guest" },
      { value: "Guest called to say they are not coming", hint: "They told us after the arrival date" },
      { value: "Other", hint: "Explain in the note" },
    ],
  },
} as const;

/**
 * Cancel or mark no-show. Reads the booking back first (guest, room, dates), then asks for a reason
 * from big rows. The database records the reason and who did it.
 */
export function BookingActionDialog({
  kind,
  open,
  guest,
  room,
  checkIn,
  checkOut,
  owed,
  depositNote,
  pending,
  offline = false,
  error,
  onCancel,
  onConfirm,
}: {
  kind: BookingActionKind;
  open: boolean;
  guest: string;
  room: string;
  checkIn: string;
  checkOut: string;
  /** Money still on the bill. Finance reviews it after a cancellation. */
  owed: number;
  /** What this does to the deposit, in words (see depositOutcomeNote). */
  depositNote?: string | null | undefined;
  pending: boolean;
  offline?: boolean;
  /** Plain-words problem from the last try; shown in the dialog so it is not missed. */
  error?: string | undefined;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}) {
  const c = COPY[kind];
  const Icon = c.icon;
  const [reason, setReason] = useState<string>();
  const [note, setNote] = useState("");
  const [shakeRef, shake] = useShake<HTMLDivElement>();
  const other = reason === "Other";
  const valid = Boolean(reason) && (!other || note.trim().length >= 3);

  useEffect(() => {
    if (!open) {
      setReason(undefined);
      setNote("");
    }
  }, [open]);

  const close = () => {
    if (pending) return;
    setReason(undefined);
    setNote("");
    onCancel();
  };

  const submit = () => {
    if (!reason) return shake();
    if (!valid) return shake();
    if (pending || offline) return;
    const text = other ? note.trim() : note.trim() ? `${reason}. ${note.trim()}` : reason;
    onConfirm(text);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[94dvh] gap-0 overflow-y-auto p-0 sm:max-w-[500px]">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle className="font-display text-[22px] font-bold">{c.title}</DialogTitle>
          <DialogDescription>{c.description}</DialogDescription>
        </DialogHeader>

        {/* The read-back: who, which room, which dates */}
        <div className="surface-brand mx-6 mt-5 flex items-start gap-4 rounded-xl px-5 py-4">
          <Icon className="mt-1 size-9 shrink-0" strokeWidth={1.7} aria-hidden />
          <div className="min-w-0">
            <span className="font-display block truncate text-[26px] leading-tight font-extrabold tracking-[-0.01em]">{guest}</span>
            <span className="mt-0.5 block text-[15px] font-semibold text-muted-foreground">{room}</span>
            <span className="num mt-0.5 block text-[15px] text-muted-foreground">
              {format(parseISO(checkIn), "EEE d MMM")} to {format(parseISO(checkOut), "EEE d MMM")} · {nightsWord(nightsBetween(checkIn, checkOut))}
            </span>
          </div>
        </div>

        {owed > 0 && (
          <p className="mx-6 mt-3 flex items-start gap-2 rounded-xl bg-[#fbe6e6] px-4 py-3 text-[14.5px] font-semibold text-[var(--danger)]">
            <TriangleAlert className="mt-0.5 size-4.5 shrink-0" aria-hidden />
            <span>
              <span className="num">{formatCedis(owed)}</span> is still on this bill. Finance will need to look at it.
            </span>
          </p>
        )}

        {depositNote && (
          <p className="mx-6 mt-3 rounded-xl bg-[#fbf0dc] px-4 py-3 text-[14.5px] font-semibold text-[var(--ochre-ink)]">{depositNote}</p>
        )}

        <form
          className="space-y-4 px-6 pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <fieldset className="space-y-2">
            <legend className="mb-2 text-[14px] font-bold">{c.legend}</legend>
            {c.reasons.map((r) => (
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
                  name="booking-reason"
                  value={r.value}
                  checked={reason === r.value}
                  onChange={() => setReason(r.value)}
                />
                <span>
                  <span className="block text-[15px] font-bold">{r.value}</span>
                  <span className="block text-[13px] text-muted-foreground">{r.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <div>
            <label htmlFor="booking-note" className="mb-1.5 block text-[13px] font-medium">
              Note {other ? "" : <span className="font-normal text-muted-foreground">(optional)</span>}
            </label>
            <Textarea
              id="booking-note"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={other ? "Say what happened" : "Anything the team should know"}
            />
            {other && note.trim().length < 3 && <p className="mt-1 text-xs text-muted-foreground">At least 3 letters</p>}
          </div>

          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-xl bg-[#fbe6e6] px-4 py-3 text-[14.5px] font-semibold text-[var(--danger)]">
              <TriangleAlert className="mt-0.5 size-4.5 shrink-0" aria-hidden />
              {error}
            </p>
          )}

          <div ref={shakeRef} className="grid grid-cols-[1fr_1.4fr] gap-2.5 pb-6">
            <Button type="button" size="lg" variant="outline" onClick={close} disabled={pending}>
              {c.keep}
            </Button>
            <Button type="submit" size="lg" variant="destructive" disabled={pending || offline} aria-disabled={!valid}>
              <TextSwap>{offline ? "No internet" : pending ? c.pending : c.confirm}</TextSwap>
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
