import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Construction } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
export const Route = createFileRoute("/_shell/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Serene Court" },
      { name: "description", content: "Settings for Serene Court." },
      { property: "og:title", content: "Settings — Serene Court" },
      { property: "og:description", content: "Settings for Serene Court." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <Outlet />;
}
