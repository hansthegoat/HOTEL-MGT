import { createFileRoute } from "@tanstack/react-router";
import { UnitTypesPage } from "@/features/operations/UnitTypesPage";
export const Route = createFileRoute("/_shell/unit-types")({
  head: () => ({
    meta: [
      { title: "Unit types — Megalos Charis Inn" },
      { name: "description", content: "Read-only accommodation categories and base rates." },
      { property: "og:title", content: "Unit types — Megalos Charis Inn" },
      { property: "og:description", content: "Read-only accommodation categories and base rates." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: UnitTypesPage,
});
