import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";
import { TextSwap } from "@/components/motion/TextSwap";
import {
  checkoutReservation,
  BalanceReasonRequiredError,
  type BalanceReason,
  type getReservations,
} from "@/lib/api/reservations";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { friendlyError } from "@/lib/errors";
import { useOnline, OFFLINE_REASON } from "@/hooks/use-online";
import { TakePaymentDialog } from "@/features/payments/TakePaymentDialog";
import { CheckInDialog } from "@/features/guest-id/CheckInDialog";
import { BillSummary } from "@/features/extras/BillLines";
import { getBillCharges } from "@/lib/api/extras";
import { CheckoutBalanceDialog } from "./CheckoutBalanceDialog";

export type Reservation = Awaited<ReturnType<typeof getReservations>>[number];

const firstName = (name: string) => name.split(" ")[0] ?? name;

/** Green "Check in <name>" button. It opens the guest-ID step; the server rejects anything not allowed. */
export function CheckInButton({ r, className, size = "default" }: { r: Reservation; className?: string; size?: "default" | "sm" | "lg" }) {
  const online = useOnline();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size={size} className={className} disabled={!online} onClick={() => setOpen(true)}>
        <TextSwap>{!online ? OFFLINE_REASON : `Check in ${firstName(r.guest)}`}</TextSwap>
      </Button>
      <CheckInDialog open={open} r={r} onClose={() => setOpen(false)} />
    </>
  );
}

/** "Check out" with the balance-reason step when the guest still owes money. */
export function CheckOutButton({
  r,
  className,
  size = "default",
  variant = "default",
}: {
  r: Reservation;
  className?: string;
  size?: "default" | "sm" | "lg";
  variant?: "default" | "outline";
}) {
  const qc = useQueryClient();
  const online = useOnline();
  const once = useSingleFlight();
  // Amount owed while the reason dialog is open; null when closed
  const [owedPrompt, setOwedPrompt] = useState<number | null>(null);
  const [paying, setPaying] = useState(false);
  const bill = useQuery({
    queryKey: ["reservation", r.id, "bill"],
    queryFn: () => getBillCharges(r.id),
    enabled: owedPrompt !== null,
    retry: 0,
  });
  const m = useMutation({
    mutationFn: (balance?: { reason: BalanceReason; note?: string }) => checkoutReservation(r.id, balance),
    onSuccess: (result) => {
      setOwedPrompt(null);
      const owed = result.outstanding_balance ?? 0;
      toast.success(`${r.guest} checked out`, {
        description:
          owed > 0
            ? `Still owes ${formatCurrency(owed)}. Follow up in Finance.`
            : result.task_created
              ? "Room sent to housekeeping."
              : "A clean was already planned for this room.",
      });
      qc.invalidateQueries();
    },
    onError: (err: unknown) => {
      // The balance changed since the screen loaded: ask for a reason with the server's amount
      if (err instanceof BalanceReasonRequiredError) return setOwedPrompt(err.owed);
      toast.error("Check-out failed", { description: friendlyError(err) });
    },
  });
  return (
    <>
      <Button
        size={size}
        variant={variant}
        className={className}
        disabled={m.isPending || !online}
        onClick={() => {
          if (m.isPending) return;
          if (r.balance > 0) setOwedPrompt(r.balance);
          else once((done) => m.mutate(undefined, { onSettled: done }));
        }}
      >
        <TextSwap>{!online ? OFFLINE_REASON : m.isPending ? "Checking out…" : "Check out"}</TextSwap>
      </Button>
      <CheckoutBalanceDialog
        open={owedPrompt !== null && !paying}
        guest={r.guest}
        room={r.unitName}
        owed={owedPrompt ?? 0}
        pending={m.isPending}
        offline={!online}
        onCancel={() => setOwedPrompt(null)}
        onTakePayment={() => setPaying(true)}
        bill={<BillSummary charges={bill.data} />}
        onConfirm={(reason, note) => once((done) => m.mutate({ reason, note }, { onSettled: done }))}
      />
      <TakePaymentDialog
        open={paying}
        reservationId={r.id}
        guest={r.guest}
        phone={r.guestPhone}
        room={r.unitName}
        owed={owedPrompt ?? r.balance}
        onClose={() => setPaying(false)}
      />
    </>
  );
}
