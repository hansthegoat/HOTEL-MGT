import { createFileRoute } from "@tanstack/react-router";
import { NotBuiltYet } from "@/components/shared/NotBuiltYet";

export const Route = createFileRoute("/_shell/reports")({
  head: () => ({ meta: [{ title: "Reports — Megalos Charis Inn" }] }),
  component: () => (
    <NotBuiltYet
      title="Reports"
      what="Reports will show occupancy, income and tax figures for any period."
    />
  ),
});
