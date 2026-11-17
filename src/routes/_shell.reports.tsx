import { createFileRoute } from "@tanstack/react-router";
import { ReportsPage } from "@/features/reports/ReportsPage";
export const Route = createFileRoute("/_shell/reports")({
  head: () => ({
    meta: [
      { title: "Reports — Megalos Charis Inn" },
      {
        name: "description",
        content: "Hospitality performance and Ghana tax reports for Megalos Charis Inn.",
      },
      { property: "og:title", content: "Reports — Megalos Charis Inn" },
      {
        property: "og:description",
        content: "Hospitality performance and Ghana tax reports for Megalos Charis Inn.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReportsPage,
});
