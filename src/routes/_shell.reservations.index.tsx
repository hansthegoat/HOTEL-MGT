import { createFileRoute } from "@tanstack/react-router";
import { ReservationsListPage } from "@/features/finance/ReservationPage";
import { FILTERS, type BookingFilter } from "@/features/bookings/status";
export const Route = createFileRoute("/_shell/reservations/")({
  validateSearch: (s: Record<string, unknown>): { filter?: BookingFilter } => {
    const f = FILTERS.find((x) => x.id === s["filter"]);
    return f ? { filter: f.id } : {};
  },
  head: () => ({
    meta: [
      { title: "Reservations and folios — Megalos Charis Inn" },
      { name: "description", content: "Reservation folios and locked financial terms." },
      { property: "og:title", content: "Reservations and folios — Megalos Charis Inn" },
      { property: "og:description", content: "Reservation folios and locked financial terms." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReservationsListPage,
});
