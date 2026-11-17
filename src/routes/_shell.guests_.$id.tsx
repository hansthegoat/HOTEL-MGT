import { createFileRoute } from "@tanstack/react-router";
import { GuestDetailPage } from "@/features/guests/GuestsPage";
export const Route = createFileRoute("/_shell/guests_/$id")({
  head: () => ({
    meta: [
      { title: "Guest profile — Megalos Charis Inn" },
      { name: "description", content: "Guest profile and stay history for Megalos Charis Inn." },
      { property: "og:title", content: "Guest profile — Megalos Charis Inn" },
      { property: "og:description", content: "Guest profile and stay history for Megalos Charis Inn." },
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
