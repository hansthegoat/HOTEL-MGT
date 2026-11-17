import { createFileRoute, notFound } from "@tanstack/react-router";
import { Construction } from "lucide-react";
import { navItems } from "@/components/layout/nav";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageTransition } from "@/components/motion/PageTransition";

export const Route = createFileRoute("/_shell/$section")({
  beforeLoad: ({ params }) => {
    if (!navItems.some((n) => n.to === `/${params.section}`)) throw notFound();
  },
  head: ({ params }) => {
    const t = navItems.find((n) => n.to === `/${params.section}`)?.title ?? "Unavailable";
    return {
      meta: [
        { title: `${t} — Megalos Charis Inn` },
        { name: "description", content: `${t} for Megalos Charis Inn.` },
        { property: "og:title", content: `${t} — Megalos Charis Inn` },
        { property: "og:description", content: `${t} for Megalos Charis Inn.` },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: Section,
});

function Section() {
  const { section } = Route.useParams();
  const item = navItems.find((n) => n.to === `/${section}`)!;
  return (
    <PageTransition>
      <PageHeader title={item.title} />
      <div className="rounded-lg border border-border bg-card shadow-sm">
        <EmptyState
          icon={Construction}
          title={`${item.title} is scheduled for the next release.`}
        />
      </div>
    </PageTransition>
  );
}
