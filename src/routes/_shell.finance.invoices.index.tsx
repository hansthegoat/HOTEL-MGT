import { createFileRoute } from "@tanstack/react-router";
import { InvoicesPage } from "@/features/finance/InvoicesPage";
export const Route = createFileRoute("/_shell/finance/invoices/")({
  head: () => ({
    meta: [
      { title: "Tax invoices — Megalos Charis Inn" },
      {
        name: "description",
        content: "Tax invoices and secure financial controls for Megalos Charis Inn.",
      },
      { property: "og:title", content: "Tax invoices — Megalos Charis Inn" },
      { property: "og:description", content: "Tax invoices and audited hospitality payments." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <InvoicesPage />;
}
