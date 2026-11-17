import { createFileRoute } from "@tanstack/react-router";
import { DashboardPage } from "@/features/finance/DashboardPage";
export const Route = createFileRoute("/_shell/finance/")({
  head: () => ({
    meta: [
      { title: "Finance dashboard — Megalos Charis Inn" },
      {
        name: "description",
        content: "Finance dashboard and secure financial controls for Megalos Charis Inn.",
      },
      { property: "og:title", content: "Finance dashboard — Megalos Charis Inn" },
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
