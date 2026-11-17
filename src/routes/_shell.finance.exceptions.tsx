import { createFileRoute } from "@tanstack/react-router";
import { ExceptionsPage } from "@/features/finance/ExceptionsPage";
export const Route = createFileRoute("/_shell/finance/exceptions")({
  head: () => ({
    meta: [
      { title: "Payment exceptions — Megalos Charis Inn" },
      {
        name: "description",
        content: "Payment exceptions and secure financial controls for Megalos Charis Inn.",
      },
      { property: "og:title", content: "Payment exceptions — Megalos Charis Inn" },
      {
        property: "og:description",
        content: "Payment exceptions and audited hospitality payments.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <ExceptionsPage />;
}
