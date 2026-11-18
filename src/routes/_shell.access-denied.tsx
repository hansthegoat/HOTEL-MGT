import { createFileRoute } from "@tanstack/react-router";
import { AccessDeniedPage } from "@/components/system/SystemPages";
import { rolesPhrase } from "@/components/system/access";
import { getStaff } from "@/lib/auth";
import { landingFor } from "@/lib/operations";
export const Route = createFileRoute("/_shell/access-denied")({
  head: () => ({
    meta: [
      { title: "Access denied — Megalos Charis Inn" },
      { name: "description", content: "Staff access permissions for Megalos Charis Inn." },
      { property: "og:title", content: "Access denied — Megalos Charis Inn" },
      { property: "og:description", content: "Staff access permissions for Megalos Charis Inn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { from?: string } => {
    const from = s["from"];
    return typeof from === "string" && from.startsWith("/") ? { from } : {};
  },
  component: Page,
});
function Page() {
  const { from } = Route.useSearch();
  return <AccessDeniedPage roles={rolesPhrase(from)} homeTo={landingFor(getStaff().role)} />;
}
