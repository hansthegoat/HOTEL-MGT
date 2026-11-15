import { createFileRoute } from "@tanstack/react-router";
import { UnitsPage } from "@/features/operations/UnitsPage";
export const Route = createFileRoute("/_shell/units/")({
  head: () => ({
    meta: [
      { title: "Units — Serene Court" },
      { name: "description", content: "Physical inventory and readiness for Serene Court." },
      { property: "og:title", content: "Units — Serene Court" },
      { property: "og:description", content: "Physical inventory and readiness for Serene Court." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: UnitsPage,
});
