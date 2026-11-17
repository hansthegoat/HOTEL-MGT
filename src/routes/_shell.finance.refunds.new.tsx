import { createFileRoute } from "@tanstack/react-router";
import { NewRefundPage } from "@/features/finance/RefundsPage";
export const Route = createFileRoute("/_shell/finance/refunds/new")({
  validateSearch: (s: Record<string, unknown>): { payment?: string | undefined } => ({
    payment: typeof s["payment"] === "string" ? s["payment"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Request refund — Megalos Charis Inn" },
      {
        name: "description",
        content: "Request refund and secure financial controls for Megalos Charis Inn.",
      },
      { property: "og:title", content: "Request refund — Megalos Charis Inn" },
      { property: "og:description", content: "Request refund and audited hospitality payments." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <NewRefundPage paymentId={Route.useSearch().payment} />;
}
