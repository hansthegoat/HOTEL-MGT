import { createFileRoute } from "@tanstack/react-router";
import { ReconciliationPage } from "@/features/finance/ReconciliationPage";
export const Route = createFileRoute("/_shell/finance/reconciliation/$date")({
  head: () => ({
    meta: [
      { title: "Historical reconciliation — Serene Court" },
      {
        name: "description",
        content: "Historical reconciliation and secure financial controls for Serene Court.",
      },
      { property: "og:title", content: "Historical reconciliation — Serene Court" },
      {
        property: "og:description",
        content: "Historical reconciliation and audited hospitality payments.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <ReconciliationPage date={Route.useParams().date} />;
}
