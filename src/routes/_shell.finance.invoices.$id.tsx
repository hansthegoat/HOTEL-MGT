import { createFileRoute } from "@tanstack/react-router";
import { InvoiceDetailPage } from "@/features/finance/InvoicesPage";
export const Route = createFileRoute("/_shell/finance/invoices/$id")({
  head: () => ({
    meta: [
      { title: "Tax invoice detail — Megalos Charis Inn" },
      {
        name: "description",
        content: "Tax invoice detail and secure financial controls for Megalos Charis Inn.",
      },
      { property: "og:title", content: "Tax invoice detail — Megalos Charis Inn" },
      {
        property: "og:description",
        content: "Tax invoice detail and audited hospitality payments.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <InvoiceDetailPage id={Route.useParams().id} />;
}
