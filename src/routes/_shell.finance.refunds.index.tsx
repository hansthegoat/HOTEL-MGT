import { createFileRoute } from "@tanstack/react-router";
import { RefundsPage } from "@/features/finance/RefundsPage";
export const Route = createFileRoute("/_shell/finance/refunds/")({
  head: () => ({
    meta: [
      { title: "Refunds — Megalos Charis Inn" },
      { name: "description", content: "Refunds and secure financial controls for Megalos Charis Inn." },
      { property: "og:title", content: "Refunds — Megalos Charis Inn" },
      { property: "og:description", content: "Refunds and audited hospitality payments." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <RefundsPage />;
}
