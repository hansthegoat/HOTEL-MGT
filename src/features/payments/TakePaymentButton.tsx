import { useState } from "react";
import { CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TakePaymentDialog } from "./TakePaymentDialog";

/** Green "Take payment" button that opens the dialog. Shown only when something is owed. */
export function TakePaymentButton({
  reservationId,
  guest,
  room,
  owed,
  phone,
  size = "lg",
}: {
  reservationId: string;
  guest: string;
  phone?: string | undefined;
  room?: string;
  owed: number;
  size?: "default" | "sm" | "lg";
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size={size} onClick={() => setOpen(true)}>
        <CreditCard aria-hidden /> Take payment
      </Button>
      <TakePaymentDialog open={open} reservationId={reservationId} guest={guest} phone={phone} room={room} owed={owed} onClose={() => setOpen(false)} />
    </>
  );
}
