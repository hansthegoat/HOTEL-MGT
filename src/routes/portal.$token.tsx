import { createFileRoute } from "@tanstack/react-router";
import { PortalPage } from "@/features/portal/PortalPage";
export const Route = createFileRoute("/portal/$token")({
  head: () => ({
    meta: [
      { title: "Guest portal — Serene Court" },
      {
        name: "description",
        content: "Private guest stay details and registration for Serene Court.",
      },
      { property: "og:title", content: "Guest portal — Serene Court" },
      {
        property: "og:description",
        content: "Private guest stay details and registration for Serene Court.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: Page,
});
function Page() {
  return <PortalPage token={Route.useParams().token} />;
}
