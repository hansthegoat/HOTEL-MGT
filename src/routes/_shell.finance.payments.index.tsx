import { createFileRoute } from "@tanstack/react-router";
import { PaymentsPage } from "@/features/finance/PaymentsPage";
export const Route = createFileRoute("/_shell/finance/payments/")({
  head: () => ({
    meta: [
      { title: "Payments — Serene Court" },
      { name: "description", content: "Payments and secure financial controls for Serene Court." },
      { property: "og:title", content: "Payments — Serene Court" },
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
