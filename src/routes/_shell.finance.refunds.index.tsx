import { createFileRoute } from "@tanstack/react-router";
import { NotBuiltYet } from "@/components/shared/NotBuiltYet";

export const Route = createFileRoute("/_shell/finance/refunds/")({
  head: () => ({ meta: [{ title: "Refunds — Megalos Charis Inn" }] }),
  component: () => (
    <NotBuiltYet
      title="Refunds"
      what="Refunds will let staff request money back to a guest and let a manager approve it."
    />
  ),
});
