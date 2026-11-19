import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, DoorOpen } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useShake } from "@/components/motion/useShake";
import { useOperations } from "@/features/operations/use-operations";
import { TakePaymentDialog } from "@/features/payments/TakePaymentDialog";
import { checkInReservation, createReservation, getReservation, getReservations } from "@/lib/api/reservations";
import { supabase } from "@/lib/supabase";
import { friendlyError } from "@/lib/errors";
import { useOnline } from "@/hooks/use-online";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { getUnits } from "@/lib/api/operations";
import { canOverrideNoId, emptyIdDraft, idTypeLabel, maskIdNumber, resolveCheckInId, type CheckInId, type IdDraft } from "@/features/guest-id/id-rules";
import { GuestIdFields, IdOnFileCard, NoIdOverride } from "@/features/guest-id/GuestIdFields";
import { safeRoles, useIdOnFile } from "@/features/guest-id/CheckInDialog";
import { WalkInDone, WalkInGuestStep, WalkInReadBack, WalkInRoomStep, type GuestHit } from "./WalkInViews";
import {
  bookThenCheckIn,
  clampNights,
  iso,
  isRoomTaken,
  leaveDate,
  leaveLabel,
  normalisePhone,
  phoneKey,
  pickWalkInRooms,
  type WalkInUnit,
  roomWords,
} from "./walkin-logic";

type Step = "room" | "guest" | "id" | "confirm" | "done";

const TITLES: Record<Step, { title: string; hint: string }> = {
  room: { title: "Walk-in: pick a room", hint: "Step 1 of 4" },
  guest: { title: "Who is staying?", hint: "Step 2 of 4" },
  id: { title: "Guest ID", hint: "Step 3 of 4" },
  confirm: { title: "Check it, then check in", hint: "Step 4 of 4" },
  done: { title: "Checked in", hint: "All done" },
};

/** Past guests, read-only. Matching on the last nine digits so "024 123 4567" finds "+233241234567". */
function useGuestByPhone(phone: string, enabled: boolean): GuestHit | undefined {
  const all = useQuery({
    queryKey: ["walkin-guests"],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("guests").select("id, full_name, phone");
      if (error) throw error;
      return (data ?? [])
        .filter((g) => g.phone)
        .map((g) => ({ id: String(g.id), name: String(g.full_name ?? ""), phone: String(g.phone) }));
    },
  });
  const check = phone.trim() ? normalisePhone(phone) : undefined;
  if (!check?.ok || !all.data) return undefined;
  const key = phoneKey(check.value);
  return all.data.find((g) => g.name && phoneKey(g.phone) === key);
}

/**
 * Walk-in in one dialog: room, guest and nights, read-back, then book and check in. The booking is made
 * once (one request id); if check-in fails afterwards the booking stays and only check-in is retried.
 */
export function WalkInDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const online = useOnline();
  const once = useSingleFlight();
  const [shakeRef, shake] = useShake<HTMLDivElement>();
  const ops = useOperations();
  const bookings = useQuery({ queryKey: ["reservations"], queryFn: getReservations, enabled: open });

  const [step, setStep] = useState<Step>("room");
  const [unit, setUnit] = useState<WalkInUnit>();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [nights, setNights] = useState(1);
  const [declined, setDeclined] = useState<string>();
  const [usingId, setUsingId] = useState<string>();
  const [touched, setTouched] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [bookingId, setBookingId] = useState<string>();
  const [paying, setPaying] = useState(false);
  const [idDraft, setIdDraft] = useState<IdDraft>(emptyIdDraft);
  const [changeId, setChangeId] = useState(false);
  const [noId, setNoId] = useState(false);
  const [noIdReason, setNoIdReason] = useState("");
  const [idTouched, setIdTouched] = useState(false);
  const [idProblem, setIdProblem] = useState<string>();
  const [checkInId, setCheckInId] = useState<CheckInId>();
  const requestId = useRef(crypto.randomUUID());
  const canOverride = canOverrideNoId(safeRoles());

  // A fresh walk-in every time the dialog opens
  useEffect(() => {
    if (!open) return;
    requestId.current = crypto.randomUUID();
    setStep("room");
    setUnit(undefined);
    setName("");
    setPhone("");
    setNights(1);
    setDeclined(undefined);
    setUsingId(undefined);
    setTouched(false);
    setNotice(undefined);
    setProblem(undefined);
    setBookingId(undefined);
    setPaying(false);
    setIdDraft(emptyIdDraft());
    setChangeId(false);
    setNoId(false);
    setNoIdReason("");
    setIdTouched(false);
    setIdProblem(undefined);
    setCheckInId(undefined);
  }, [open]);

  const today = new Date();
  const todayIso = iso(today);
  const leaveIso = iso(leaveDate(today, nights));
  const leaves = leaveLabel(leaveIso);

  // Nightly rates live on the units table; a room with no rate set simply shows none
  const rates = useQuery({ queryKey: ["units"], queryFn: getUnits, enabled: open });
  const rooms = useMemo(() => {
    if (!ops.data || !bookings.data) return undefined;
    const byId = new Map((rates.data ?? []).map((u) => [u.id, u.rate]));
    const units: WalkInUnit[] = ops.data.units.map((u) => ({ ...u, rate: byId.get(u.id) ?? null }));
    return pickWalkInRooms(units, bookings.data, iso(new Date()));
  }, [ops.data, bookings.data, rates.data]);

  const found = useGuestByPhone(phone, open && step === "guest");
  const match = found && found.id !== declined ? found : undefined;
  const using = match && usingId === match.id ? match : undefined;
  const guestName = using ? using.name : name.trim();
  // A past guest may already have an ID on file: then nothing needs typing
  const onFile = useIdOnFile(using?.id, open && (step === "id" || step === "confirm"));
  const useOnFile = Boolean(onFile.data) && !changeId;

  const phoneCheck = phone.trim() ? normalisePhone(phone) : undefined;
  const phoneError = touched && phoneCheck && !phoneCheck.ok ? phoneCheck.message : undefined;
  const nameError = touched && guestName.length < 2 ? "Type the guest's name." : undefined;

  const reservation = useQuery({
    queryKey: ["reservation", bookingId],
    queryFn: () => getReservation(bookingId as string),
    enabled: step === "done" && Boolean(bookingId),
  });

  const refresh = () => {
    for (const key of [["reservations"], ["guests"], ["operations"], ["reservation"], ["walkin-guests"]]) {
      void qc.invalidateQueries({ queryKey: key });
    }
  };

  const m = useMutation({
    mutationFn: () => {
      if (!unit) throw new Error("Pick a room.");
      return bookThenCheckIn({
        existingReservationId: bookingId,
        onBooked: setBookingId,
        create: () =>
          createReservation({
            requestId: requestId.current,
            unitId: unit.id,
            checkIn: todayIso,
            checkOut: leaveIso,
            ...(using
              ? { guestId: using.id }
              : { guestName: guestName, ...(phoneCheck?.ok ? { guestPhone: phoneCheck.value } : {}) }),
          }),
        checkIn: (id) => checkInReservation(id, checkInId),
      });
    },
    retry: 0,
    onSuccess: (r) => {
      refresh();
      if (r.ok) {
        setProblem(undefined);
        setStep("done");
        return;
      }
      if (r.stage === "book" && isRoomTaken(r.error)) {
        // Someone else got the room first: back to the list, now refreshed
        requestId.current = crypto.randomUUID();
        setNotice(`${unit ? roomWords(unit.name) : "That room"} was just taken. Pick another room.`);
        setUnit(undefined);
        setStep("room");
        return;
      }
      setProblem(
        r.stage === "checkin"
          ? `${guestName}'s booking is saved, but check-in did not go through. ${friendlyError(r.error)} Tap Check in to try again.`
          : friendlyError(r.error),
      );
      shake();
    },
    onError: (e) => {
      setProblem(friendlyError(e));
      shake();
    },
  });

  const close = () => {
    if (m.isPending) return;
    if (bookingId && step !== "done") toast.message("The booking is saved.", { description: "Check the guest in from Today." });
    onClose();
  };

  const next = () => {
    setTouched(true);
    if (guestName.length < 2) return;
    if (phoneCheck && !phoneCheck.ok) return;
    setProblem(undefined);
    setStep("id");
  };

  const nextFromId = () => {
    setIdTouched(true);
    const r = resolveCheckInId({ useOnFile, draft: idDraft, noId, reason: noIdReason, canOverride });
    if (!r.ok) {
      setIdProblem(r.message);
      shake();
      return;
    }
    setIdProblem(undefined);
    setCheckInId(r.value);
    setStep("confirm");
  };

  const idLine =
    checkInId?.kind === "new"
      ? `${idTypeLabel(checkInId.type)} ${maskIdNumber(checkInId.type, checkInId.number)} · ${checkInId.nationality}`
      : checkInId?.kind === "on_file" && onFile.data
        ? `${idTypeLabel(onFile.data.idType)} ${onFile.data.idMasked} (on file)`
        : checkInId?.kind === "none"
          ? "No ID: manager's reason recorded"
          : undefined;

  const t = TITLES[step];
  const owed = reservation.data?.balance;

  return (
    <>
      <Dialog open={open && !paying} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-h-[94dvh] gap-0 overflow-y-auto p-0 sm:max-w-[520px]">
          <DialogHeader className="px-6 pt-6 pb-4">
            <p className="flex items-center gap-1.5 text-[13px] font-bold text-muted-foreground">
              <DoorOpen className="size-4" aria-hidden /> {t.hint}
            </p>
            <DialogTitle className="font-display text-[22px] font-bold">{t.title}</DialogTitle>
            <DialogDescription className="sr-only">Check in a guest who has just walked in.</DialogDescription>
          </DialogHeader>

          <div key={step} className="content-reveal">
            {step === "room" && (
              <WalkInRoomStep
                rooms={rooms}
                loading={ops.isPending || bookings.isPending}
                error={ops.isError || bookings.isError}
                notice={notice}
                onRetry={() => {
                  void ops.refetch();
                  void bookings.refetch();
                }}
                onPick={(u) => {
                  setUnit(u);
                  setNotice(undefined);
                  setStep("guest");
                }}
              />
            )}
            {step === "guest" && unit && (
              <WalkInGuestStep
                room={unit.name}
                name={using ? using.name : name}
                phone={phone}
                nights={nights}
                leaves={leaves}
                nameError={nameError}
                phoneError={phoneError}
                match={match}
                usingMatch={Boolean(using)}
                onName={setName}
                onPhone={(v) => {
                  setPhone(v);
                  setUsingId(undefined);
                }}
                onNights={(n) => setNights(clampNights(n))}
                onUseMatch={(use) => {
                  if (!match) return;
                  setUsingId(use ? match.id : undefined);
                  if (!use) setDeclined(match.id);
                }}
                onBack={() => setStep("room")}
                onNext={next}
              />
            )}
            {step === "id" && unit && (
              <div ref={shakeRef}>
                <form
                  className="space-y-4 px-6 pb-6"
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    nextFromId();
                  }}
                >
                  <p className="text-[15px] font-semibold text-muted-foreground">{guestName}</p>
                  {noId ? null : useOnFile && onFile.data ? (
                    <IdOnFileCard id={onFile.data} onChange={() => setChangeId(true)} />
                  ) : (
                    <GuestIdFields draft={idDraft} onChange={setIdDraft} touched={idTouched} askPhone={false} idPrefix="wi-id" />
                  )}
                  {canOverride && (
                    <NoIdOverride on={noId} onToggle={setNoId} reason={noIdReason} onReason={setNoIdReason} touched={idTouched} />
                  )}
                  {idProblem && (
                    <p role="alert" className="rounded-xl bg-[#fbe6e6] px-4 py-3 text-[14.5px] font-semibold text-[var(--danger)]">
                      {idProblem}
                    </p>
                  )}
                  <div className="grid grid-cols-[1fr_1.6fr] gap-2.5 pt-1">
                    <Button type="button" size="lg" variant="outline" onClick={() => setStep("guest")}>
                      <ArrowLeft aria-hidden /> Back
                    </Button>
                    <Button type="submit" size="lg">
                      Next
                    </Button>
                  </div>
                </form>
              </div>
            )}
            {step === "confirm" && unit && (
              <div ref={shakeRef}>
                <WalkInReadBack
                  guest={guestName}
                  room={unit.name}
                  leaves={leaves}
                  nights={nights}
                  rate={unit.rate ?? null}
                  idLine={idLine}
                  pending={m.isPending}
                  offline={!online}
                  problem={problem}
                  booked={Boolean(bookingId)}
                  onBack={() => setStep("id")}
                  onConfirm={() => once((done) => m.mutate(undefined, { onSettled: done }))}
                />
              </div>
            )}
            {step === "done" && unit && (
              <WalkInDone
                guest={guestName}
                room={unit.name}
                leaves={leaves}
                owed={owed}
                onTakePayment={() => setPaying(true)}
                onDone={onClose}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
      {bookingId && unit && (
        <TakePaymentDialog
          open={open && paying}
          reservationId={bookingId}
          guest={guestName}
          phone={phone}
          room={unit.name}
          owed={owed ?? 0}
          onRecorded={() => void reservation.refetch()}
          onClose={() => setPaying(false)}
        />
      )}
    </>
  );
}

/** The green "Walk-in" button with its dialog. Pass `open` and `onOpenChange` to open it from elsewhere (a link). */
export function WalkInButton({
  size = "lg",
  open: openProp,
  onOpenChange,
  className,
}: {
  size?: "default" | "sm" | "lg";
  open?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  className?: string | undefined;
}) {
  const [own, setOwn] = useState(false);
  const open = openProp ?? own;
  const set = (o: boolean) => {
    setOwn(o);
    onOpenChange?.(o);
  };
  return (
    <>
      <Button size={size} className={className} onClick={() => set(true)}>
        <DoorOpen aria-hidden /> Walk-in
      </Button>
      <WalkInDialog open={open} onClose={() => set(false)} />
    </>
  );
}
