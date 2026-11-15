import { createFileRoute } from "@tanstack/react-router";
import { ExceptionsPage } from "@/features/finance/ExceptionsPage";
export const Route = createFileRoute("/_shell/finance/exceptions")({
  head: () => ({
    meta: [
      { title: "Payment exceptions — Serene Court" },
      {
        name: "description",
        content: "Payment exceptions and secure financial controls for Serene Court.",
      },
      { property: "og:title", content: "Payment exceptions — Serene Court" },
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
