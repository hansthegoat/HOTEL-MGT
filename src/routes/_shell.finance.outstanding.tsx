import { createFileRoute } from "@tanstack/react-router";
import { OutstandingPage } from "@/features/finance/OutstandingPage";
export const Route = createFileRoute("/_shell/finance/outstanding")({
  head: () => ({
    meta: [
      { title: "Outstanding balances — Serene Court" },
      {
        name: "description",
        content: "Outstanding balances and secure financial controls for Serene Court.",
      },
      { property: "og:title", content: "Outstanding balances — Serene Court" },
      {
        property: "og:description",
        content: "Outstanding balances and audited hospitality payments.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <OutstandingPage />;
}
