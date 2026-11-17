import { createFileRoute } from "@tanstack/react-router";
import { HousekeepingPage } from "@/features/operations/HousekeepingPage";
export const Route = createFileRoute("/_shell/housekeeping/")({
  head: () => ({
    meta: [
      { title: "Housekeeping — Megalos Charis Inn" },
      { name: "description", content: "Assign and manage cleaning tasks at Megalos Charis Inn." },
      { property: "og:title", content: "Housekeeping — Megalos Charis Inn" },
      { property: "og:description", content: "Assign and manage cleaning tasks at Megalos Charis Inn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: HousekeepingPage,
});
