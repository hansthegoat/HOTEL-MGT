import { createFileRoute } from "@tanstack/react-router";
import { PaymentDetailPage } from "@/features/finance/PaymentDetailPage";
export const Route = createFileRoute("/_shell/finance/payments/$id")({
  head: () => ({
    meta: [
      { title: "Payment detail — Megalos Charis Inn" },
      {
        name: "description",
        content: "Payment detail and secure financial controls for Megalos Charis Inn.",
      },
      { property: "og:title", content: "Payment detail — Megalos Charis Inn" },
      { property: "og:description", content: "Payment detail and audited hospitality payments." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <PaymentDetailPage id={Route.useParams().id} />;
}
