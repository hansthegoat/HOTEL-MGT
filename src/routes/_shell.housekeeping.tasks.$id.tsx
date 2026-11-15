import { createFileRoute } from "@tanstack/react-router";
import { TaskDetailPage } from "@/features/operations/TaskDetailPage";
export const Route = createFileRoute("/_shell/housekeeping/tasks/$id")({
  head: () => ({
    meta: [
      { title: "Cleaning task — Serene Court" },
      { name: "description", content: "Checklist, photos and activity for a cleaning task." },
      { property: "og:title", content: "Cleaning task — Serene Court" },
      {
        property: "og:description",
        content: "Checklist, photos and activity for a cleaning task.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  const { id } = Route.useParams();
  return <TaskDetailPage id={id} />;
}
