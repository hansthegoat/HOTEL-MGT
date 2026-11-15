import { createFileRoute } from "@tanstack/react-router";
import { NotificationsPage } from "@/features/communications/NotificationsPage";
export const Route = createFileRoute("/_shell/settings/notifications")({
  head: () => ({
    meta: [
      { title: "Guest communications — Serene Court" },
      {
        name: "description",
        content: "Notification templates, delivery automation and outbox for Serene Court.",
      },
      { property: "og:title", content: "Guest communications — Serene Court" },
      {
        property: "og:description",
        content: "Notification templates, delivery automation and outbox for Serene Court.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: NotificationsPage,
});
