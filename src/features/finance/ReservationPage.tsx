import { SendMessageDialog } from "@/features/communications/SendMessageDialog";
import { crmAccess, portalToken } from "@/lib/hospitality";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { getReservations, unitById, updateReservation } from "@/lib/mock-data";
import { getStaff } from "@/lib/auth";
import { termsLocked, ownsReservation, ownerFinance } from "@/lib/finance";
import { formatDate } from "@/lib/utils";
import { useFinance } from "./use-finance";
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
export function ReservationPage({ id }: { id: string }) {
  const q = useFinance();
  const role = getStaff().role;
  const r = getReservations().find((r) => r.id === id && ownsReservation(r, role));
  const [edit, setEdit] = useState(false);
  const [adjust, setAdjust] = useState(false);
  if (q.isPending) return <FinanceSkeleton detail />;
  if (q.isError)
    return <ErrorAlert message="Folio could not be loaded." onRetry={() => q.refetch()} />;
  if (!r) return <FinanceEmpty title="Reservation not found" />;
  const locked = termsLocked(id);
  return (
    <>
      <PageHeader
        title={r.guest}
        subtitle={r.code}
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
            ["Unit", unitById(r.unitId).name],
            [
              "Dates",
              <span className="num">
                {formatDate(r.checkIn)} → {formatDate(r.checkOut)}
              </span>,
            ],
            ["Total", <AmountDisplay amount={r.total} />],
            ["Status", r.status],
          ]}
        />
      </Section>
      <Section title="Folio">
        <p className="label-caps">Current balance</p>
        <div className="my-4">
          <AmountDisplay amount={q.data?.folios[id]?.balance ?? r.balance} large />
        </div>
        {(q.data?.folios[id]?.balance ?? r.balance) > 0 && (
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
              try {
                updateReservation(id, { total: Number(fd.get("total")) });
                toast.success("Unpaid reservation terms updated");
                setEdit(false);
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Terms locked");
              }
            }}
          >
            <Field label="Booking total (GHS)">
              <Input name="total" type="number" min="1" step="0.01" defaultValue={r.total} />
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
  const role = getStaff().role;
  return (
    <>
      <PageHeader title="Reservations" />
      {getReservations()
        .filter((r) => ownsReservation(r, role))
        .map((r) => (
          <Link
            key={r.id}
            to="/reservations/$id"
            params={{ id: r.id }}
            className="flex items-center justify-between border-b border-border py-3 hover:bg-hover"
          >
            <span>
              {r.guest} · <span className="num text-xs text-muted-foreground">{r.code}</span>
            </span>
            <span className="text-xs text-muted-foreground">
              {termsLocked(r.id) ? "Financial terms locked" : r.status}
            </span>
          </Link>
        ))}
    </>
  );
}
