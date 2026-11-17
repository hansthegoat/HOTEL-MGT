import { createFileRoute } from "@tanstack/react-router";
import { PortalPage } from "@/features/portal/PortalPage";
export const Route = createFileRoute("/portal/$token")({
  head: () => ({
    meta: [
      { title: "Guest portal — Megalos Charis Inn" },
      {
        name: "description",
        content: "Private guest stay details and registration for Megalos Charis Inn.",
      },
      { property: "og:title", content: "Guest portal — Megalos Charis Inn" },
      {
        property: "og:description",
        content: "Private guest stay details and registration for Megalos Charis Inn.",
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
