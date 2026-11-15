import { createFileRoute } from "@tanstack/react-router";
import { RefundsPage } from "@/features/finance/RefundsPage";
export const Route = createFileRoute("/_shell/finance/refunds/")({
  head: () => ({
    meta: [
      { title: "Refunds — Serene Court" },
      { name: "description", content: "Refunds and secure financial controls for Serene Court." },
      { property: "og:title", content: "Refunds — Serene Court" },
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
