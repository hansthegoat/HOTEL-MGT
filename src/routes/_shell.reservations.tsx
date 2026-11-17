import { createFileRoute, Outlet } from "@tanstack/react-router";
export const Route = createFileRoute("/_shell/reservations")({
  head: () => ({
    meta: [
      { title: "Reservations — Megalos Charis Inn" },
      { name: "description", content: "Reservations for Megalos Charis Inn." },
      { property: "og:title", content: "Reservations — Megalos Charis Inn" },
      { property: "og:description", content: "Reservations for Megalos Charis Inn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Outlet,
});
