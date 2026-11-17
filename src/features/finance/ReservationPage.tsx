import { SendMessageDialog } from "@/features/communications/SendMessageDialog";
import { crmAccess, portalToken } from "@/lib/hospitality";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { getReservation, getReservations, updateReservation } from "@/lib/api/reservations";
import { getStaff } from "@/lib/auth";
import { termsLocked, ownerFinance } from "@/lib/finance";
import { formatDate } from "@/lib/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Section, Field, ConfirmDialog } from "@/components/operations/Primitives";
import {
  AmountDisplay,
  Facts,
  DisabledAction,
  FinanceSkeleton,
  FinanceEmpty,
} from "@/components/finance/Primitives";
import { toast } from "sonner";
import { parseISO } from "date-fns";

export function ReservationPage({ id }: { id: string }) {
  const qc = useQueryClient();
  const role = getStaff().role;
  const [edit, setEdit] = useState(false);
  const [adjust, setAdjust] = useState(false);

  // FETCH REAL DATA
  const { data: r, isLoading, isError, refetch } = useQuery({
    queryKey: ["reservation", id],
    queryFn: () => getReservation(id),
  });

  if (isLoading) return <FinanceSkeleton detail />;
  if (isError) return <ErrorAlert message="Reservation could not be loaded." onRetry={() => refetch()} />;
  if (!r) return <FinanceEmpty title="Reservation not found" />;

  const locked = termsLocked(id);

  const handleUpdate = async (newTotal: number) => {
    try {
      await updateReservation(id, { balance: newTotal });
      toast.success("Unpaid reservation terms updated");
      setEdit(false);
      qc.invalidateQueries({ queryKey: ["reservation", id] });
      qc.invalidateQueries({ queryKey: ["reservations"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Terms locked");
    }
  };

  return (
    <>
      <PageHeader
        title={r.guest}
        subtitle={r.id.substring(0, 8).toUpperCase()}
        actions={
          locked ? (
            <DisabledAction tip="Financial terms are locked after payment. Cancel and rebook, or open an owner adjustment.">
              <Button disabled>Edit</Button>
            </DisabledAction>
          ) : (
            <Button variant="outline" onClick={() => setEdit(true)}>
              Edit
            </Button>
          )
        }
      />
      {crmAccess(role) && (
        <div className="mb-5 flex flex-wrap gap-3">
          <SendMessageDialog reservationId={id} />
          <Button asChild variant="outline">
            <Link to="/portal/$token" params={{ token: portalToken(id) }}>
              Open guest portal
            </Link>
          </Button>
        </div>
      )}
      <Section title="Reservation">
        <Facts
          items={[
            ["Unit", r.unitName],
            [
              "Dates",
              <span className="num">
                {formatDate(parseISO(r.checkIn))} → {formatDate(parseISO(r.checkOut))}
              </span>,
            ],
            ["Total", <AmountDisplay amount={r.balance} />],
            ["Status", <span className="capitalize">{r.status}</span>],
          ]}
        />
      </Section>
      <Section title="Folio">
        <p className="label-caps">Current balance</p>
        <div className="my-4">
          <AmountDisplay amount={r.balance} large />
        </div>
        {r.balance > 0 && (
          <Button asChild>
            <Link to="/finance/payment-requests/new" search={{ reservation: id }}>
              Create Payment Request
            </Link>
          </Button>
        )}
        {locked && ownerFinance(role) && (
          <Button variant="ghost" onClick={() => setAdjust(true)}>
            Open owner adjustment
          </Button>
        )}
      </Section>
      <Dialog open={edit} onOpenChange={setEdit}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reservation terms</DialogTitle>
            <DialogDescription>
              Unpaid terms only. Posted financial terms are locked.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              handleUpdate(Number(fd.get("total")));
            }}
          >
            <Field label="Booking total (GHS)">
              <Input name="total" type="number" min="1" step="0.01" defaultValue={r.balance} />
            </Field>
            <Button className="mt-4" type="submit">
              Save unpaid terms
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={adjust}
        onClose={() => setAdjust(false)}
        title="Request owner adjustment"
        requireReason
        freeReason
        description="Adjustment review is reserved for the Phase 4 approval queue; no posted amount will be changed here."
        onConfirm={() => toast.info("Owner adjustment requires approval queue — no amount changed")}
      />
    </>
  );
}

export function ReservationsListPage() {
  const { data: reservations, isLoading } = useQuery({
    queryKey: ["reservations"],
    queryFn: getReservations,
  });

  if (isLoading) return <FinanceSkeleton />;

  return (
    <>
      <PageHeader title="Reservations" />
      {reservations?.map((r) => (
        <Link
          key={r.id}
          to="/reservations/$id"
          params={{ id: r.id }}
          className="flex items-center justify-between border-b border-border py-3 hover:bg-hover"
        >
          <span>
            {r.guest} · <span className="num text-xs text-muted-foreground">{r.id.substring(0,8).toUpperCase()}</span>
          </span>
          <span className="text-xs text-muted-foreground">
            {r.status}
          </span>
        </Link>
      ))}
    </>
  );
}