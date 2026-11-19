import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { parseISO, startOfDay } from "date-fns";
import { CalendarX2 } from "lucide-react";
import { toast } from "sonner";
import {
  cancelReservation,
  getBookingEvents,
  getBookingMoney,
  getReservation,
  getReservations,
  markNoShow,
} from "@/lib/api/reservations";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { EmptyState } from "@/components/shared/EmptyState";
import { getStaff } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { useOnline } from "@/hooks/use-online";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { CheckInButton } from "@/features/front-desk/FrontDeskActions";
import { BookingActionDialog, type BookingActionKind } from "@/features/bookings/BookingActionDialog";
import { BookingDetailSkeleton, BookingDetailView } from "@/features/bookings/BookingDetailView";
import { BookingsListView } from "@/features/bookings/BookingsListView";
import { NewBookingDialog } from "@/features/bookings/NewBookingDialog";
import { WalkInDialog } from "@/features/walkin/WalkInDialog";
import { useSearch } from "@tanstack/react-router";
import { FRONT_OFFICE, kindOf, type BookingFilter } from "@/features/bookings/status";
import { TakePaymentButton } from "@/features/payments/TakePaymentButton";
import { depositOutcomeNote } from "@/features/bookings/deposit";
import { EditReservationDialog } from "./EditReservationDialog";
import { BookingMail } from "@/features/receipts/BookingMail";
import { getBillCharges } from "@/lib/api/extras";
import { BillLines } from "@/features/extras/BillLines";
import { AddExtraButton } from "@/features/extras/AddExtraDialog";
import { MaskedId } from "@/features/guest-id/GuestIdFields";
import { safeRoles, useIdOnFile } from "@/features/guest-id/CheckInDialog";
import { canSeeGuestIds } from "@/features/guest-id/id-rules";

const safeUserId = () => {
  try {
    return getStaff().id;
  } catch {
    return "";
  }
};

const isFrontOffice = () => getStaff().roles.some((x) => (FRONT_OFFICE as readonly string[]).includes(x));

/** One booking: guest, stay, money, what happened, and cancel / no-show / edit. */
export function ReservationPage({ id }: { id: string }) {
  const qc = useQueryClient();
  const online = useOnline();
  const once = useSingleFlight();
  const [action, setAction] = useState<BookingActionKind | null>(null);
  const [problem, setProblem] = useState<string>();

  const res = useQuery({ queryKey: ["reservation", id], queryFn: () => getReservation(id) });
  const money = useQuery({ queryKey: ["reservation", id, "money"], queryFn: () => getBookingMoney(id) });
  const events = useQuery({ queryKey: ["reservation", id, "events"], queryFn: () => getBookingEvents(id) });
  const bill = useQuery({ queryKey: ["reservation", id, "bill"], queryFn: () => getBillCharges(id) });
  const roles = safeRoles();
  const seesIds = canSeeGuestIds(roles);
  const idOnFile = useIdOnFile(res.data?.guestId, seesIds);

  const act = useMutation({
    mutationFn: ({ kind, reason }: { kind: BookingActionKind; reason: string }) =>
      kind === "cancel" ? cancelReservation(id, reason) : markNoShow(id, reason),
    onSuccess: (_r, { kind }) => {
      toast.success(kind === "cancel" ? "Booking cancelled" : "Marked as no-show", {
        description: res.data ? `${res.data.guest}, ${res.data.unitName}` : "",
      });
      void qc.invalidateQueries({ queryKey: ["reservation", id] });
      void qc.invalidateQueries({ queryKey: ["reservations"] });
      void qc.invalidateQueries({ queryKey: ["guests"] });
      void qc.invalidateQueries({ queryKey: ["operations"] });
      setAction(null);
    },
    onError: (e) => setProblem(friendlyError(e)),
  });

  if (res.isLoading) return <BookingDetailSkeleton />;
  if (res.isError) return <ErrorAlert message="Couldn't load this booking." onRetry={() => res.refetch()} />;
  const r = res.data;
  if (!r) return <EmptyState icon={CalendarX2} title="This booking could not be found." />;

  const front = isFrontOffice();
  // Dates and room change through a server function that re-checks availability and records why.
  // Charges are nightly, so a change never alters money already posted.
  const k = kindOf(r.status);
  const canEdit = front && (k === "booked" || k === "staying");
  const owedNow = money.data?.balance ?? r.balance;
  const canTakePayment = front && (k === "booked" || k === "staying") && owedNow > 0;

  const close = () => {
    setAction(null);
    setProblem(undefined);
  };

  return (
    <>
      <BookingDetailView
        booking={r}
        money={{ data: money.data, loading: money.isPending, error: money.isError, retry: () => money.refetch() }}
        events={{ data: events.data, loading: events.isPending, error: events.isError, retry: () => events.refetch() }}
        canEdit={canEdit}
        isFrontOffice={front}
        editAction={<EditReservationDialog id={id} unitId={r.unitId} checkIn={r.checkIn} checkOut={r.checkOut} status={r.status} />}
        checkInAction={
          front && k === "booked" && parseISO(r.checkIn) <= startOfDay(new Date()) ? <CheckInButton r={r} size="lg" /> : undefined
        }
        paymentAction={
          canTakePayment ? <TakePaymentButton reservationId={id} guest={r.guest} phone={r.guestPhone} room={r.unitName} owed={owedNow} /> : undefined
        }
        moneyExtra={<BookingMail reservationId={id} />}
        extraAction={
          k === "staying" || k === "left" ? (
            <AddExtraButton size="lg" target={{ reservationId: id, guest: r.guest, room: r.unitName, status: r.status }} />
          ) : undefined
        }
        bill={
          <BillLines
            charges={bill.data}
            loading={bill.isPending}
            error={bill.isError}
            retry={() => void bill.refetch()}
            roles={roles}
            userId={safeUserId()}
            reservationId={id}
          />
        }
        guestIdLine={
          seesIds && idOnFile.data ? (
            <MaskedId guestId={idOnFile.data.guestId} type={idOnFile.data.idType} masked={idOnFile.data.idMasked} canReveal />
          ) : undefined
        }
        onCancel={() => setAction("cancel")}
        onNoShow={() => setAction("no_show")}
      />
      {(["cancel", "no_show"] as const).map((kind) => (
        <BookingActionDialog
          key={kind}
          kind={kind}
          open={action === kind}
          guest={r.guest}
          room={r.unitName}
          checkIn={r.checkIn}
          checkOut={r.checkOut}
          owed={money.data?.balance ?? r.balance}
          depositNote={depositOutcomeNote(kind, { status: r.depositStatus ?? "not_needed", due: r.depositDue ?? null, dueBy: r.depositDueBy ?? null }, r.checkIn, new Date())}
          pending={act.isPending}
          offline={!online}
          error={problem}
          onCancel={close}
          onConfirm={(reason) => {
            setProblem(undefined);
            once((done) => act.mutate({ kind, reason }, { onSettled: done }));
          }}
        />
      ))}
    </>
  );
}

export function ReservationsListPage() {
  const [adding, setAdding] = useState(false);
  const [walkIn, setWalkIn] = useState(false);
  const filter = (useSearch({ strict: false }) as { filter?: BookingFilter }).filter;
  const { data, isPending, isError, refetch } = useQuery({ queryKey: ["reservations"], queryFn: getReservations });
  return (
    <>
      <BookingsListView
        rows={data}
        loading={isPending}
        error={isError}
        retry={() => refetch()}
        canCreate={isFrontOffice()}
        onNew={() => setAdding(true)}
        onWalkIn={() => setWalkIn(true)}
        initialFilter={filter}
      />
      <NewBookingDialog open={adding} onClose={() => setAdding(false)} />
      <WalkInDialog open={walkIn} onClose={() => setWalkIn(false)} />
    </>
  );
}
