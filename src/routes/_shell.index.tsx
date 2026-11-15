import { createFileRoute } from "@tanstack/react-router";
import { OverviewPage } from "@/features/overview/OverviewPage";

export const Route = createFileRoute("/_shell/")({
  head: () => ({
    meta: [
      { title: "Overview — Serene Court" },
      {
        name: "description",
        content: "Occupancy, revenue, arrivals and items needing attention today.",
      },
      { property: "og:title", content: "Overview — Serene Court" },
      {
        property: "og:description",
        content: "Occupancy, revenue, arrivals and items needing attention today.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OverviewPage,
});
