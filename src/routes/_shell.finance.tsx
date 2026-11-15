import { createFileRoute } from "@tanstack/react-router";
import { FinanceLayout } from "@/features/finance/FinanceLayout";
export const Route = createFileRoute("/_shell/finance")({
  head: () => ({
    meta: [
      { title: "Finance — Serene Court" },
      { name: "description", content: "Finance for Serene Court." },
      { property: "og:title", content: "Finance — Serene Court" },
      { property: "og:description", content: "Finance for Serene Court." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FinanceLayout,
});
