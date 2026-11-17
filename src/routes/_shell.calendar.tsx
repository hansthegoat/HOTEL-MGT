import { createFileRoute } from "@tanstack/react-router";
import { CalendarPage } from "@/features/calendar/CalendarPage";

export const Route = createFileRoute("/_shell/calendar")({
  head: () => ({
    meta: [
      { title: "Calendar — Megalos Charis Inn" },
      {
        name: "description",
        content: "Unit availability and reservations across the coming weeks.",
      },
      { property: "og:title", content: "Calendar — Megalos Charis Inn" },
      {
        property: "og:description",
        content: "Unit availability and reservations across the coming weeks.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CalendarPage,
});
