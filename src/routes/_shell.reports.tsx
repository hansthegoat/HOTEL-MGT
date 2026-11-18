import { createFileRoute } from "@tanstack/react-router";
import { ReportsPage } from "@/features/reports/ReportsPage";

export const Route = createFileRoute("/_shell/reports")({
  head: () => ({ meta: [{ title: "Reports — Megalos Charis Inn" }] }),
  component: ReportsPage,
});
