import { createFileRoute } from "@tanstack/react-router";
import { GuestsPage } from "@/features/guests/GuestsPage";
export const Route = createFileRoute("/_shell/guests")({
  head: () => ({
    meta: [
      { title: "Guests — Serene Court" },
      { name: "description", content: "Guest directory and relationships for Serene Court." },
      { property: "og:title", content: "Guests — Serene Court" },
      {
        property: "og:description",
        content: "Guest directory and relationships for Serene Court.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: GuestsPage,
});
