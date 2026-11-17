import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Pencil } from "lucide-react";
import { TextSwap } from "@/components/motion/TextSwap";
import { getUnits } from "@/lib/api/operations";
import { changeReservation } from "@/lib/api/reservations";
import { friendlyError } from "@/lib/errors";
import { useSingleFlight } from "@/hooks/use-single-flight";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[14px] font-bold">{label}</span>
      {children}
    </label>
  );
}

interface Props {
  id: string;
  unitId: string;
  checkIn: string;
  checkOut: string;
  /** Display status, e.g. "Confirmed" or "Checked In". */
  status: string;
}

/**
 * Change a booking's room or dates. The database re-checks availability and records the reason and
 * who made the change. Charges are nightly, so no money changes here. A checked-in guest can only
 * have the check-out date moved.
 */
export function EditReservationDialog({ id, unitId, checkIn, checkOut, status }: Props) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const once = useSingleFlight();
  const checkedIn = status === "Checked In";
  const { data: units } = useQuery({ queryKey: ["units"], queryFn: getUnits, enabled: open });

  const mutation = useMutation({
    mutationFn: (v: { unitId: string; checkIn: string; checkOut: string; reason: string }) =>
      changeReservation(id, v),
    onSuccess: (r) => {
      toast.success(r.changed ? "Booking updated" : "Nothing to change");
      void qc.invalidateQueries({ queryKey: ["reservation", id] });
      void qc.invalidateQueries({ queryKey: ["reservations"] });
      void qc.invalidateQueries({ queryKey: ["guests"] });
      setOpen(false);
    },
    onError: (e) => toast.error("Could not change the booking", { description: friendlyError(e) }),
  });

  return (
    <>
      <Button size="lg" variant="outline" onClick={() => setOpen(true)}>
        <Pencil aria-hidden /> Edit booking
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="font-display text-[22px] font-bold">Change booking</DialogTitle>
            <DialogDescription>
              {checkedIn
                ? "The guest is checked in, so only the check-out date can change."
                : "Pick a new room or dates. Availability is checked again when you save."}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              const next = {
                unitId: checkedIn ? unitId : String(d.get("unit") || unitId),
                checkIn: checkedIn ? checkIn : String(d.get("from")),
                checkOut: String(d.get("to")),
                reason: String(d.get("reason") ?? "").trim(),
              };
              if (!(next.checkOut > next.checkIn)) {
                toast.error("Check-out must be after check-in");
                return;
              }
              if (next.reason.length < 3) {
                toast.error("Give a reason for the change");
                return;
              }
              once((done) => mutation.mutate(next, { onSettled: done }));
            }}
          >
            <Field label="Room">
              <select
                name="unit"
                defaultValue={unitId}
                disabled={checkedIn}
                className="h-12 w-full rounded-lg border border-input bg-card px-3 text-[16px] shadow-sm disabled:opacity-60"
              >
                {(units ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} · {u.type}
                  </option>
                ))}
                {!units && <option value={unitId}>Current unit</option>}
              </select>
            </Field>
            <Field label="Arrives">
              <Input type="date" name="from" className="h-12 text-[16px] md:text-[16px]" defaultValue={checkIn} disabled={checkedIn} required />
            </Field>
            <Field label="Leaves">
              <Input type="date" name="to" className="h-12 text-[16px] md:text-[16px]" defaultValue={checkOut} required />
            </Field>
            <Field label="Reason">
              <Textarea name="reason" required minLength={3} placeholder="Why is the booking changing? e.g. guest asked for another day" />
            </Field>
            <Button type="submit" size="lg" className="w-full" disabled={mutation.isPending}>
              <TextSwap>{mutation.isPending ? "Saving…" : "Save changes"}</TextSwap>
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
