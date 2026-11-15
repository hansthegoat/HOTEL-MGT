import { createFileRoute } from "@tanstack/react-router";
import { IssueDetailPage } from "@/features/operations/IssueDetailPage";
export const Route = createFileRoute("/_shell/maintenance/$id")({
  head: () => ({
    meta: [
      { title: "Maintenance issue — Serene Court" },
      { name: "description", content: "Maintenance issue progress and resolution." },
      { property: "og:title", content: "Maintenance issue — Serene Court" },
      { property: "og:description", content: "Maintenance issue progress and resolution." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  const { id } = Route.useParams();
  return <IssueDetailPage id={id} />;
}
