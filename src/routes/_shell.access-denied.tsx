import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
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
  component: Page,
});
function Page() {
  return (
    <EmptyState
      icon={ShieldAlert}
      title="Access denied"
      action={
        <Button asChild variant="outline">
          <Link to={landingFor(getStaff().role)}>Return to your workspace</Link>
        </Button>
      }
    />
  );
}
