import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Construction } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
export const Route = createFileRoute("/_shell/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Megalos Charis Inn" },
      { name: "description", content: "Settings for Megalos Charis Inn." },
      { property: "og:title", content: "Settings — Megalos Charis Inn" },
      { property: "og:description", content: "Settings for Megalos Charis Inn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <Outlet />;
}
