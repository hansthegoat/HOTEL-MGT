import { createFileRoute } from "@tanstack/react-router";
import { QuickAddPage } from "@/features/rooms/QuickAddPage";
export const Route = createFileRoute("/_shell/units/quick-add")({
  head: () => ({ meta: [{ title: "Add several rooms — Megalos Charis Inn" }] }),
  component: QuickAddPage,
});

