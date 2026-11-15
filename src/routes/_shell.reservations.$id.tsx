import { createFileRoute } from "@tanstack/react-router";
import { ReservationPage } from "@/features/finance/ReservationPage";
export const Route = createFileRoute("/_shell/reservations/$id")({
  head: () => ({
    meta: [
      { title: "Reservation folio — Serene Court" },
      {
        name: "description",
        content: "Reservation folio and secure financial controls for Serene Court.",
      },
      { property: "og:title", content: "Reservation folio — Serene Court" },
      {
        property: "og:description",
        content: "Reservation folio and audited hospitality payments.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <ReservationPage id={Route.useParams().id} />;
}
