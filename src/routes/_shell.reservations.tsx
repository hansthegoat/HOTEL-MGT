import { createFileRoute, Outlet } from "@tanstack/react-router";
export const Route = createFileRoute("/_shell/reservations")({
  head: () => ({
    meta: [
      { title: "Reservations — Serene Court" },
      { name: "description", content: "Reservations for Serene Court." },
      { property: "og:title", content: "Reservations — Serene Court" },
      { property: "og:description", content: "Reservations for Serene Court." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Outlet,
});
