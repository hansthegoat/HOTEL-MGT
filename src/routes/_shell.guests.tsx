import { createFileRoute } from "@tanstack/react-router";
import { GuestsPage } from "@/features/guests/GuestsPage";
export const Route = createFileRoute("/_shell/guests")({
  head: () => ({
    meta: [
      { title: "Guests — Megalos Charis Inn" },
      { name: "description", content: "Guest directory and relationships for Megalos Charis Inn." },
      { property: "og:title", content: "Guests — Megalos Charis Inn" },
      {
        property: "og:description",
        content: "Guest directory and relationships for Megalos Charis Inn.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: GuestsPage,
});
