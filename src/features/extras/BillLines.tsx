import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Ban, BedDouble, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { TextSwap } from "@/components/motion/TextSwap";
import { Skeleton } from "@/components/shared/Skeleton";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { useOnline, OFFLINE_REASON } from "@/hooks/use-online";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { friendlyError } from "@/lib/errors";
import { voidExtraCharge } from "@/lib/api/extras";
import { cn, formatCedis } from "@/lib/utils";
import type { Role } from "@/lib/operations";
import { CATEGORY_ICON } from "./AddExtraDialog";
import { REASON_MIN, canVoidExtra, summariseBill, type ChargeRow, type ExtraCategory } from "./extras-logic";

const dayWord = (c: ChargeRow) => {
  try {
    return format(parseISO(c.businessDate ?? c.createdAt), "EEE d MMM");
  } catch {
    return "";
  }
};

/**
 * The bill, line by line: room nights first, then extras. A voided extra stays on the bill, struck through
 * and stamped Void, with who voided it and why. Totals match the money figures above.
 */
export function BillLines({
  charges,
  loading,
  error,
  retry,
  roles,
  userId,
  reservationId,
}: {
  charges: ChargeRow[] | undefined;
  loading: boolean;
  error: boolean;
  retry: () => void;
  roles: readonly Role[];
  userId: string;
  reservationId: string;
}) {
  const [voiding, setVoiding] = useState<ChargeRow | null>(null);
  if (error) return <ErrorAlert message="Couldn't load the bill lines." onRetry={retry} />;
  if (loading || !charges)
    return (
      <div className="grid gap-2" aria-hidden>
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  const bill = summariseBill(charges);
  if (!bill.rooms.length && !bill.extras.length)
    return <p className="text-[15px] text-muted-foreground">Nothing has been charged yet. Room nights are added each night.</p>;

  return (
    <div className="grid gap-5">
      <section aria-label="Room nights">
        <h3 className="mb-2 flex items-center gap-1.5 text-[14px] font-bold text-muted-foreground">
          <BedDouble className="size-4" aria-hidden /> Room nights
        </h3>
        {bill.rooms.length ? (
          <ul className="divide-y divide-border">
            {bill.rooms.map((c) => (
              <li key={c.id} className="flex items-baseline justify-between gap-4 py-2 text-[15px]">
                <span className="min-w-0">
                  <span className="num">{dayWord(c)}</span>
                  <span className="text-muted-foreground"> · {c.description.replace(/^Room charge - /, "")}</span>
                </span>
                <span className="num shrink-0 font-semibold">{formatCedis(c.amount)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[14px] text-muted-foreground">No nights charged yet.</p>
        )}
        <p className="mt-1 flex justify-between border-t border-border pt-2 text-[15px] font-bold">
          <span>Room nights total</span>
          <span className="num">{formatCedis(bill.roomTotal)}</span>
        </p>
      </section>

      {bill.extras.length > 0 && (
        <section aria-label="Extras">
          <h3 className="mb-2 text-[14px] font-bold text-muted-foreground">Extras</h3>
          <ul className="divide-y divide-border">
            {bill.extras.map((c) => {
              const Icon = CATEGORY_ICON[(c.category ?? "other") as ExtraCategory] ?? CATEGORY_ICON.other;
              const voided = Boolean(c.voidedAt);
              return (
                <li key={c.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5 py-2.5">
                  <span className="flex min-w-0 flex-1 basis-56 gap-2.5">
                    <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0">
                      <span className={cn("block text-[15px] font-semibold", voided && "text-muted-foreground line-through")}>
                        {c.description}
                      </span>
                      <span className="num block text-[13px] text-muted-foreground">
                        {dayWord(c)}
                        {c.createdByName ? ` · ${c.createdByName}` : ""}
                      </span>
                      {(c.priceOverride || c.afterCheckout) && c.priceReason && (
                        <span className="mt-0.5 flex items-start gap-1 text-[13px] font-semibold text-[var(--ochre-ink)]">
                          <ShieldAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                          {c.listPrice != null ? `List price ${formatCedis(c.listPrice)}. ` : ""}&ldquo;{c.priceReason}&rdquo;
                        </span>
                      )}
                      {voided && (
                        <span className="mt-0.5 block text-[13px] font-semibold text-danger">
                          Voided{c.voidedByName ? ` by ${c.voidedByName}` : ""}
                          {c.voidReason ? `: “${c.voidReason}”` : ""}
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {voided && (
                      <span className="inline-flex h-7 items-center gap-1 rounded-full border-[1.5px] border-danger px-2.5 text-[12px] font-bold text-danger uppercase">
                        <Ban className="size-3.5" aria-hidden /> Void
                      </span>
                    )}
                    <span className={cn("num font-semibold", voided && "text-muted-foreground line-through")}>{formatCedis(c.amount)}</span>
                    {canVoidExtra(roles, userId, c) && (
                      <Button size="sm" variant="ghost" className="text-danger hover:text-danger" onClick={() => setVoiding(c)}>
                        Void
                      </Button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-1 flex justify-between border-t border-border pt-2 text-[15px] font-bold">
            <span>Extras total</span>
            <span className="num">{formatCedis(bill.extrasTotal)}</span>
          </p>
        </section>
      )}

      <p className="flex justify-between rounded-xl bg-hover px-4 py-3 text-[16px] font-bold">
        <span>Bill total</span>
        <span className="num">{formatCedis(bill.charged)}</span>
      </p>

      <VoidExtraDialog charge={voiding} reservationId={reservationId} onClose={() => setVoiding(null)} />
    </div>
  );
}

function VoidExtraDialog({ charge, reservationId, onClose }: { charge: ChargeRow | null; reservationId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const online = useOnline();
  const once = useSingleFlight();
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string>();
  const m = useMutation({
    mutationFn: () => voidExtraCharge(charge!.id, reason.trim()),
    retry: 0,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["reservation", reservationId] });
      void qc.invalidateQueries({ queryKey: ["reservations"] });
      void qc.invalidateQueries({ queryKey: ["attention"] });
      setReason("");
      onClose();
    },
    onError: (e) => setProblem(friendlyError(e)),
  });
  const ok = reason.trim().length >= REASON_MIN;
  return (
    <Dialog
      open={Boolean(charge)}
      onOpenChange={(o) => {
        if (!o && !m.isPending) {
          setReason("");
          setProblem(undefined);
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle className="font-display text-[22px] font-bold">Void this extra?</DialogTitle>
          <DialogDescription>It stays on the bill, struck through, and stops counting. This cannot be undone.</DialogDescription>
        </DialogHeader>
        {charge && (
          <div className="rounded-xl bg-[#fbe6e6] px-5 py-4">
            <span className="block text-[13.5px] font-semibold">Take off the bill</span>
            <span className="num block text-[32px] leading-tight font-extrabold">{formatCedis(charge.amount)}</span>
            <span className="block text-[15px] font-semibold">{charge.description}</span>
          </div>
        )}
        <label htmlFor="void-reason" className="text-[14px] font-bold">
          Why?
        </label>
        <Textarea
          id="void-reason"
          maxLength={300}
          value={reason}
          placeholder="e.g. Added to the wrong room"
          onChange={(e) => setReason(e.target.value)}
        />
        {problem && (
          <p role="alert" className="rounded-xl bg-[#fbe6e6] px-4 py-3 text-[14.5px] font-semibold text-[var(--danger)]">
            {problem}
          </p>
        )}
        <div className="grid grid-cols-[1fr_1.6fr] gap-2.5">
          <Button type="button" size="lg" variant="ghost" onClick={onClose} disabled={m.isPending}>
            Cancel
          </Button>
          <Button
            type="button"
            size="lg"
            variant="destructive"
            disabled={!ok || m.isPending || !online}
            onClick={() => once((done) => m.mutate(undefined, { onSettled: done }))}
          >
            <TextSwap>{!online ? OFFLINE_REASON : m.isPending ? "Voiding…" : "Void extra"}</TextSwap>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Short bill for the check-out step: room nights, each extra that counts, and the totals. */
export function BillSummary({ charges }: { charges: ChargeRow[] | undefined }) {
  if (!charges) return null;
  const bill = summariseBill(charges);
  const live = bill.extras.filter((c) => !c.voidedAt);
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 rounded-xl bg-hover px-4 py-3 text-[14.5px]">
      <dt className="py-1">Room nights ({bill.rooms.filter((c) => c.amount > 0).length})</dt>
      <dd className="num py-1 text-right font-semibold">{formatCedis(bill.roomTotal)}</dd>
      {live.map((c) => (
        <div key={c.id} className="contents">
          <dt className="py-1 text-muted-foreground">{c.description}</dt>
          <dd className="num py-1 text-right">{formatCedis(c.amount)}</dd>
        </div>
      ))}
      <dt className="border-t border-border py-1 font-bold">Bill total</dt>
      <dd className="num border-t border-border py-1 text-right font-bold">{formatCedis(bill.charged)}</dd>
    </dl>
  );
}
