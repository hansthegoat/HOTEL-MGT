import { createFileRoute } from "@tanstack/react-router";
import { ReconciliationPage } from "@/features/finance/ReconciliationPage";
export const Route = createFileRoute("/_shell/finance/reconciliation/")({
  head: () => ({
    meta: [
      { title: "Reconciliation — Serene Court" },
      {
        name: "description",
        content: "Reconciliation and secure financial controls for Serene Court.",
      },
      { property: "og:title", content: "Reconciliation — Serene Court" },
      { property: "og:description", content: "Reconciliation and audited hospitality payments." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <ReconciliationPage />;
}
