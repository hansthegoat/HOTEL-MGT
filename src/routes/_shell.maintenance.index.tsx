import { createFileRoute } from "@tanstack/react-router";
import { MaintenancePage } from "@/features/operations/MaintenancePage";
export const Route = createFileRoute("/_shell/maintenance/")({
  head: () => ({
    meta: [
      { title: "Maintenance — Megalos Charis Inn" },
      { name: "description", content: "Fault tracking and inventory availability." },
      { property: "og:title", content: "Maintenance — Megalos Charis Inn" },
      { property: "og:description", content: "Fault tracking and inventory availability." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MaintenancePage,
});
