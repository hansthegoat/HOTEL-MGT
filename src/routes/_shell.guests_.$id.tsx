import { createFileRoute } from "@tanstack/react-router";
import { GuestDetailPage } from "@/features/guests/GuestsPage";
export const Route = createFileRoute("/_shell/guests_/$id")({
  head: () => ({
    meta: [
      { title: "Guest profile — Serene Court" },
      { name: "description", content: "Guest profile and stay history for Serene Court." },
      { property: "og:title", content: "Guest profile — Serene Court" },
      { property: "og:description", content: "Guest profile and stay history for Serene Court." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: Page,
});
function Page() {
  return <GuestDetailPage id={Route.useParams().id} />;
}
