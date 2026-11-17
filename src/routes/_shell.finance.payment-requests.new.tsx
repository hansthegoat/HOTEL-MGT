import { createFileRoute } from "@tanstack/react-router";
import { NewRequestPage } from "@/features/finance/RequestsPage";
export const Route = createFileRoute("/_shell/finance/payment-requests/new")({
  validateSearch: (s: Record<string, unknown>): { reservation?: string | undefined } => ({
    reservation: typeof s["reservation"] === "string" ? s["reservation"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "New payment request — Megalos Charis Inn" },
      {
        name: "description",
        content: "New payment request and secure financial controls for Megalos Charis Inn.",
      },
      { property: "og:title", content: "New payment request — Megalos Charis Inn" },
      {
        property: "og:description",
        content: "New payment request and audited hospitality payments.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <NewRequestPage reservationId={Route.useSearch().reservation} />;
}
