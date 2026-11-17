import { createFileRoute } from "@tanstack/react-router";
import { RequestsPage } from "@/features/finance/RequestsPage";
export const Route = createFileRoute("/_shell/finance/payment-requests/")({
  head: () => ({
    meta: [
      { title: "Payment requests — Megalos Charis Inn" },
      {
        name: "description",
        content: "Payment requests and secure financial controls for Megalos Charis Inn.",
      },
      { property: "og:title", content: "Payment requests — Megalos Charis Inn" },
      { property: "og:description", content: "Payment requests and audited hospitality payments." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <RequestsPage />;
}
