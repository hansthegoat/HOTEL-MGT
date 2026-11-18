import { useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TextSwap } from "@/components/motion/TextSwap";
import { useShake } from "@/components/motion/useShake";
import { getUnits } from "@/lib/api/operations";
import { createReservation } from "@/lib/api/reservations";
import { friendlyError } from "@/lib/errors";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { useOnline } from "@/hooks/use-online";
import { formatCedis } from "@/lib/utils";
import { isAdvanceBooking } from "./deposit";
import { nightsBetween, nightsWord } from "./status";

const iso = (d: Date) => format(d, "yyyy-MM-dd");
const label = "mb-1.5 block text-[14px] font-bold";
const big = "h-12 text-[16px] md:text-[16px]";

/**
 * Takes a new booking for a guest at the desk. The database checks the room is free, creates the guest
 * and an empty bill (no charge: the room is charged one night at a time). A retry reuses the request id,
 * so a double tap can never make two bookings.
 */
export function NewBookingDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const once = useSingleFlight();
  const online = useOnline();
  const requestId = useRef(crypto.randomUUID());
  const [shakeRef, shake] = useShake<HTMLDivElement>();
  const [problem, setProblem] = useState<string>();
  const today = iso(new Date());
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(iso(addDays(new Date(), 1)));
  const { data: units, isError: unitsError, refetch } = useQuery({ queryKey: ["units"], queryFn: getUnits, enabled: open });

  const [unitPick, setUnitPick] = useState("");
  const nights = to > from ? nightsBetween(from, to) : 0;
  // Advance bookings (arriving after today) pay the first night as a deposit within 24 hours, or the room is released.
  const advance = isAdvanceBooking(from, new Date());
  const pickedRate = (units ?? []).find((u) => u.id === unitPick)?.rate ?? null;

  const m = useMutation({
    mutationFn: (v: { unitId: string; guestName: string; guestPhone: string }) =>
      createReservation({
        requestId: requestId.current,
        unitId: v.unitId,
        checkIn: from,
        checkOut: to,
        guestName: v.guestName,
        ...(v.guestPhone ? { guestPhone: v.guestPhone } : {}),
      }),
    onSuccess: (r) => {
      requestId.current = crypto.randomUUID();
      toast.success(r.deposit_status === "waiting" ? "Booking saved, waiting for the deposit" : "Booking saved");
      void qc.invalidateQueries({ queryKey: ["reservations"] });
      void qc.invalidateQueries({ queryKey: ["guests"] });
      void qc.invalidateQueries({ queryKey: ["operations"] });
      onClose();
      void nav({ to: "/reservations/$id", params: { id: r.reservation_id } });
    },
    onError: (e) => {
      setProblem(friendlyError(e));
      shake();
    },
  });

  const fail = (msg: string) => {
    setProblem(msg);
    shake();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !m.isPending && onClose()}>
      <DialogContent className="max-h-[94dvh] gap-0 overflow-y-auto p-0 sm:max-w-[500px]">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle className="font-display text-[22px] font-bold">New booking</DialogTitle>
          <DialogDescription>Fill in the guest, the room and the dates. We check the room is free.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4 px-6 pt-5"
          onSubmit={(e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget);
            const guestName = String(d.get("guest") ?? "").trim();
            const unitId = String(d.get("unit") ?? "");
            if (guestName.length < 2) return fail("Type the guest's name.");
            if (!unitId) return fail("Pick a room.");
            if (!(to > from)) return fail("The guest must leave after they arrive.");
            setProblem(undefined);
            once((done) => m.mutate({ unitId, guestName, guestPhone: String(d.get("phone") ?? "").trim() }, { onSettled: done }));
          }}
        >
          <div>
            <label htmlFor="nb-guest" className={label}>
              Guest name
            </label>
            <Input id="nb-guest" name="guest" autoComplete="off" className={big} placeholder="e.g. Ama Mensah" />
          </div>
          <div>
            <label htmlFor="nb-phone" className={label}>
              Phone <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <Input id="nb-phone" name="phone" type="tel" autoComplete="off" className={big} placeholder="e.g. 024 123 4567" />
          </div>
          <div>
            <label htmlFor="nb-unit" className={label}>
              Room
            </label>
            {unitsError ? (
              <p className="text-[14px] text-danger">
                Could not load the rooms.{" "}
                <button type="button" className="font-semibold underline" onClick={() => refetch()}>
                  Try again
                </button>
              </p>
            ) : (
              <select id="nb-unit" name="unit" className="h-12 w-full rounded-lg border border-input bg-card px-3 text-[16px] shadow-sm" value={unitPick} onChange={(e) => setUnitPick(e.target.value)}>
                <option value="" disabled>
                  {units ? "Pick a room" : "Loading rooms…"}
                </option>
                {(units ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                    {u.type ? ` · ${u.type}` : ""}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="nb-from" className={label}>
                Arrives
              </label>
              <Input id="nb-from" type="date" value={from} min={today} onChange={(e) => setFrom(e.target.value)} className={big} />
            </div>
            <div>
              <label htmlFor="nb-to" className={label}>
                Leaves
              </label>
              <Input id="nb-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={big} />
            </div>
          </div>
          <p className="num text-[15px] font-semibold text-muted-foreground">
            <TextSwap>{nights > 0 ? nightsWord(nights) : "Pick the dates"}</TextSwap>
          </p>

          {advance && nights > 0 && (
            <p className="rounded-xl bg-[#fbf0dc] px-4 py-3 text-[14.5px] font-semibold text-[var(--ochre-ink)]">
              {!unitPick
                ? "This guest arrives after today, so a deposit of the first night is due within 24 hours, or the room is released."
                : pickedRate && pickedRate > 0
                  ? `A deposit of ${formatCedis(pickedRate)} (first night) is due within 24 hours, or the room is released.`
                  : "This room has no rate, so the deposit cannot be worked out. Set the room rate first."}
            </p>
          )}

          {problem && (
            <p role="alert" className="rounded-xl bg-[#fbe6e6] px-4 py-3 text-[14.5px] font-semibold text-[var(--danger)]">
              {problem}
            </p>
          )}

          <div ref={shakeRef} className="grid grid-cols-[1fr_1.6fr] gap-2.5 pb-6">
            <Button type="button" size="lg" variant="outline" onClick={onClose} disabled={m.isPending}>
              Cancel
            </Button>
            <Button type="submit" size="lg" disabled={m.isPending || !online}>
              <TextSwap>{!online ? "No internet" : m.isPending ? "Saving…" : "Save booking"}</TextSwap>
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
