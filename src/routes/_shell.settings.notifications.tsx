import { createFileRoute } from "@tanstack/react-router";
import { NotificationsPage } from "@/features/communications/NotificationsPage";
export const Route = createFileRoute("/_shell/settings/notifications")({
  head: () => ({
    meta: [
      { title: "Guest communications — Megalos Charis Inn" },
      {
        name: "description",
        content: "Notification templates, delivery automation and outbox for Megalos Charis Inn.",
      },
      { property: "og:title", content: "Guest communications — Megalos Charis Inn" },
      {
        property: "og:description",
        content: "Notification templates, delivery automation and outbox for Megalos Charis Inn.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: NotificationsPage,
});
