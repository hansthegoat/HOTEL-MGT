import { createFileRoute } from "@tanstack/react-router";
import { RequestDetailPage } from "@/features/finance/RequestsPage";
export const Route = createFileRoute("/_shell/finance/payment-requests/$id")({
  validateSearch: (s: Record<string, unknown>): { gateway?: boolean | undefined } => ({
    gateway: s["gateway"] === true || s["gateway"] === "true",
  }),
  head: () => ({
    meta: [
      { title: "Payment request detail — Megalos Charis Inn" },
      {
        name: "description",
        content: "Payment request detail and secure financial controls for Megalos Charis Inn.",
      },
      { property: "og:title", content: "Payment request detail — Megalos Charis Inn" },
      {
        property: "og:description",
        content: "Payment request detail and audited hospitality payments.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <RequestDetailPage id={Route.useParams().id} gateway={Route.useSearch().gateway} />;
}
