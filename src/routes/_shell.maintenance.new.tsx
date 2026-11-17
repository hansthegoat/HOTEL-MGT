import { createFileRoute } from "@tanstack/react-router";
import { ReportIssuePage } from "@/features/operations/ReportIssuePage";
export const Route = createFileRoute("/_shell/maintenance/new")({
  validateSearch: (search: Record<string, unknown>): { unit?: string | undefined } => ({
    unit: typeof search["unit"] === "string" ? search["unit"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Report issue — Megalos Charis Inn" },
      { name: "description", content: "Report a maintenance fault with optional photo evidence." },
      { property: "og:title", content: "Report issue — Megalos Charis Inn" },
      {
        property: "og:description",
        content: "Report a maintenance fault with optional photo evidence.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  const { unit } = Route.useSearch();
  return <ReportIssuePage initialUnit={unit} />;
}
