import { Link } from "@tanstack/react-router";
import { getReservation, getReservations } from "@/lib/api/reservations";
import { formatDate } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Button } from "@/components/ui/button";
import { Section } from "@/components/operations/Primitives";
import {
  AmountDisplay,
  Facts,
  DisabledAction,
  FinanceSkeleton,
  FinanceEmpty,
} from "@/components/finance/Primitives";
import { parseISO } from "date-fns";

export function ReservationPage({ id }: { id: string }) {

  // FETCH REAL DATA
  const { data: r, isLoading, isError, refetch } = useQuery({
    queryKey: ["reservation", id],
    queryFn: () => getReservation(id),
  });

  if (isLoading) return <FinanceSkeleton detail />;
  if (isError) return <ErrorAlert message="Reservation could not be loaded." onRetry={() => refetch()} />;
  if (!r) return <FinanceEmpty title="Reservation not found" />;


  return (
    <>
      <PageHeader
        title={r.guest}
        subtitle={r.id.substring(0, 8).toUpperCase()}
        actions={
          // Prices and balances change only through server functions (booking changes arrive in Phase 2)
          <DisabledAction tip="Booking changes (dates, room, price) are coming with the new booking flow.">
            <Button disabled>Edit</Button>
          </DisabledAction>
        }
      />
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
      </Section>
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
      <PageHeader title="Bookings" />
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