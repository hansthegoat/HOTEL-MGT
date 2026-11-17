import { createFileRoute } from "@tanstack/react-router";
import { InvoicesPage } from "@/features/finance/InvoicesPage";
export const Route = createFileRoute("/_shell/finance/credit-notes/")({
  head: () => ({
    meta: [
      { title: "Credit notes — Megalos Charis Inn" },
      {
        name: "description",
        content: "Credit notes and secure financial controls for Megalos Charis Inn.",
      },
      { property: "og:title", content: "Credit notes — Megalos Charis Inn" },
      { property: "og:description", content: "Credit notes and audited hospitality payments." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <InvoicesPage credit />;
}
