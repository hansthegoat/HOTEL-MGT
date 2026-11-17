import { createFileRoute } from "@tanstack/react-router";
import { MyTasksPage } from "@/features/operations/MyTasksPage";
export const Route = createFileRoute("/_shell/housekeeping/my-tasks")({
  head: () => ({
    meta: [
      { title: "My Tasks — Megalos Charis Inn" },
      { name: "description", content: "Assigned cleaning tasks and live checklists." },
      { property: "og:title", content: "My Tasks — Megalos Charis Inn" },
      { property: "og:description", content: "Assigned cleaning tasks and live checklists." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MyTasksPage,
});
