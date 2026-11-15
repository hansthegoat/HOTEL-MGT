import { createFileRoute } from "@tanstack/react-router";
import { UnitDetailPage } from "@/features/operations/UnitDetailPage";
export const Route = createFileRoute("/_shell/units/$id")({
  head: () => ({
    meta: [
      { title: "Unit detail — Serene Court" },
      { name: "description", content: "Unit status, cleaning history and maintenance history." },
      { property: "og:title", content: "Unit detail — Serene Court" },
      {
        property: "og:description",
        content: "Unit status, cleaning history and maintenance history.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  const { id } = Route.useParams();
  return <UnitDetailPage id={id} />;
}
