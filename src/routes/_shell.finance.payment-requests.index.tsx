import { createFileRoute } from "@tanstack/react-router";
import { RequestsPage } from "@/features/finance/RequestsPage";
export const Route = createFileRoute("/_shell/finance/payment-requests/")({
  head: () => ({
    meta: [
      { title: "Payment requests — Serene Court" },
      {
        name: "description",
        content: "Payment requests and secure financial controls for Serene Court.",
      },
      { property: "og:title", content: "Payment requests — Serene Court" },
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
