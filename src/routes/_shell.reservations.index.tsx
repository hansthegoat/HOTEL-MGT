import { createFileRoute } from "@tanstack/react-router";
import { ReservationsListPage } from "@/features/finance/ReservationPage";
export const Route = createFileRoute("/_shell/reservations/")({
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
