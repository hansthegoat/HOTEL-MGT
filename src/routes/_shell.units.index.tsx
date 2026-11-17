import { createFileRoute } from "@tanstack/react-router";
import { UnitsPage } from "@/features/operations/UnitsPage";
export const Route = createFileRoute("/_shell/units/")({
  head: () => ({
    meta: [
      { title: "Units — Megalos Charis Inn" },
      { name: "description", content: "Physical inventory and readiness for Megalos Charis Inn." },
      { property: "og:title", content: "Units — Megalos Charis Inn" },
      { property: "og:description", content: "Physical inventory and readiness for Megalos Charis Inn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: UnitsPage,
});
