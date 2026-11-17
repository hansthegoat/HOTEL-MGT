import { createFileRoute } from "@tanstack/react-router";
import { InvoiceDetailPage } from "@/features/finance/InvoicesPage";
export const Route = createFileRoute("/_shell/finance/credit-notes/$id")({
  head: () => ({
    meta: [
      { title: "Credit note detail — Megalos Charis Inn" },
      {
        name: "description",
        content: "Credit note detail and secure financial controls for Megalos Charis Inn.",
      },
      { property: "og:title", content: "Credit note detail — Megalos Charis Inn" },
      {
        property: "og:description",
        content: "Credit note detail and audited hospitality payments.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <InvoiceDetailPage id={Route.useParams().id} credit />;
}
