import { createFileRoute } from "@tanstack/react-router";
import { PaymentsPage } from "@/features/finance/PaymentsPage";
export const Route = createFileRoute("/_shell/finance/payments/")({
  head: () => ({
    meta: [
      { title: "Payments — Megalos Charis Inn" },
      { name: "description", content: "Payments and secure financial controls for Megalos Charis Inn." },
      { property: "og:title", content: "Payments — Megalos Charis Inn" },
      { property: "og:description", content: "Payments and audited hospitality payments." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <PaymentsPage />;
}
