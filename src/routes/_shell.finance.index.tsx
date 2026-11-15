import { createFileRoute } from "@tanstack/react-router";
import { DashboardPage } from "@/features/finance/DashboardPage";
export const Route = createFileRoute("/_shell/finance/")({
  head: () => ({
    meta: [
      { title: "Finance dashboard — Serene Court" },
      {
        name: "description",
        content: "Finance dashboard and secure financial controls for Serene Court.",
      },
      { property: "og:title", content: "Finance dashboard — Serene Court" },
      {
        property: "og:description",
        content: "Finance dashboard and audited hospitality payments.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <DashboardPage />;
}
