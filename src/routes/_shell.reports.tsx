import { createFileRoute } from "@tanstack/react-router";
import { ReportsPage } from "@/features/reports/ReportsPage";
export const Route = createFileRoute("/_shell/reports")({
  head: () => ({
    meta: [
      { title: "Reports — Serene Court" },
      {
        name: "description",
        content: "Hospitality performance and Ghana tax reports for Serene Court.",
      },
      { property: "og:title", content: "Reports — Serene Court" },
      {
        property: "og:description",
        content: "Hospitality performance and Ghana tax reports for Serene Court.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReportsPage,
});
