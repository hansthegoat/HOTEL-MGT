import { createFileRoute } from "@tanstack/react-router";
import { FinanceLayout } from "@/features/finance/FinanceLayout";
export const Route = createFileRoute("/_shell/finance")({
  head: () => ({
    meta: [
      { title: "Finance — Megalos Charis Inn" },
      { name: "description", content: "Finance for Megalos Charis Inn." },
      { property: "og:title", content: "Finance — Megalos Charis Inn" },
      { property: "og:description", content: "Finance for Megalos Charis Inn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FinanceLayout,
});
