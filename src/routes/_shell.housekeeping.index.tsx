import { createFileRoute } from "@tanstack/react-router";
import { HousekeepingPage } from "@/features/operations/HousekeepingPage";
export const Route = createFileRoute("/_shell/housekeeping/")({
  head: () => ({
    meta: [
      { title: "Housekeeping — Serene Court" },
      { name: "description", content: "Assign and manage cleaning tasks at Serene Court." },
      { property: "og:title", content: "Housekeeping — Serene Court" },
      { property: "og:description", content: "Assign and manage cleaning tasks at Serene Court." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: HousekeepingPage,
});
