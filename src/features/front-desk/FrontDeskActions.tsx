import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";
import { TextSwap } from "@/components/motion/TextSwap";
import {
  checkInReservation,
  checkoutReservation,
  BalanceReasonRequiredError,
  type BalanceReason,
  type getReservations,
} from "@/lib/api/reservations";
import { CheckoutBalanceDialog } from "./CheckoutBalanceDialog";

export type Reservation = Awaited<ReturnType<typeof getReservations>>[number];

const firstName = (name: string) => name.split(" ")[0] ?? name;

/** Green "Check in <name>" button; the server rejects anything not allowed and the reason is shown. */
export function CheckInButton({ r, className, size = "default" }: { r: Reservation; className?: string; size?: "default" | "sm" | "lg" }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: () => checkInReservation(r.id),
    onSuccess: () => {
      toast.success(`${r.guest} checked in`, { description: r.unitName });
      qc.invalidateQueries();
    },
    onError: (err: Error) => toast.error("Check-in failed", { description: err.message }),
  });
  return (
    <Button size={size} className={className} disabled={m.isPending} onClick={() => m.mutate()}>
      <TextSwap>{m.isPending ? "Checking in…" : `Check in ${firstName(r.guest)}`}</TextSwap>
    </Button>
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
  // Amount owed while the reason dialog is open; null when closed
  const [owedPrompt, setOwedPrompt] = useState<number | null>(null);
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
    onError: (err: Error) => {
      // The balance changed since the screen loaded: ask for a reason with the server's amount
      if (err instanceof BalanceReasonRequiredError) return setOwedPrompt(err.owed);
      toast.error("Check-out failed", { description: err.message });
    },
  });
  return (
    <>
      <Button
        size={size}
        variant={variant}
        className={className}
        disabled={m.isPending}
        onClick={() => (r.balance > 0 ? setOwedPrompt(r.balance) : m.mutate(undefined))}
      >
        <TextSwap>{m.isPending ? "Checking out…" : "Check out"}</TextSwap>
      </Button>
      <CheckoutBalanceDialog
        open={owedPrompt !== null}
        guest={r.guest}
        owed={owedPrompt ?? 0}
        pending={m.isPending}
        onCancel={() => setOwedPrompt(null)}
        onConfirm={(reason, note) => m.mutate({ reason, note })}
      />
    </>
  );
}
