import { createFileRoute } from "@tanstack/react-router";
import { FrontDeskPage } from "@/features/front-desk/FrontDeskPage";

export const Route = createFileRoute("/_shell/front-desk")({
  head: () => ({
    meta: [
      { title: "Front Desk — Megalos Charis Inn" },
      { name: "description", content: "Arrivals, departures and in-house guests." },
      { property: "og:title", content: "Front Desk — Megalos Charis Inn" },
      { property: "og:description", content: "Arrivals, departures and in-house guests." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FrontDeskPage,
});
