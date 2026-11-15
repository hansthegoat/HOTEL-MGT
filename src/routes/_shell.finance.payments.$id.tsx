import { createFileRoute } from "@tanstack/react-router";
import { PaymentDetailPage } from "@/features/finance/PaymentDetailPage";
export const Route = createFileRoute("/_shell/finance/payments/$id")({
  head: () => ({
    meta: [
      { title: "Payment detail — Serene Court" },
      {
        name: "description",
        content: "Payment detail and secure financial controls for Serene Court.",
      },
      { property: "og:title", content: "Payment detail — Serene Court" },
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
