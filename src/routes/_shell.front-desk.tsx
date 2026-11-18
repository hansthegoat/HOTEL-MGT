import { createFileRoute } from "@tanstack/react-router";
import { FrontDeskPage } from "@/features/front-desk/FrontDeskPage";

export const Route = createFileRoute("/_shell/front-desk")({
  validateSearch: (s: Record<string, unknown>): { walkin?: "1" } => (s["walkin"] === "1" || s["walkin"] === 1 ? { walkin: "1" } : {}),
  head: () => ({
    meta: [
      { title: "Today — Megalos Charis Inn" },
      { name: "description", content: "Arrivals, departures and in-house guests." },
      { property: "og:title", content: "Today — Megalos Charis Inn" },
      { property: "og:description", content: "Arrivals, departures and in-house guests." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FrontDeskPage,
});
