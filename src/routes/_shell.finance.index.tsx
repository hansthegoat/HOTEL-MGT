import { createFileRoute } from "@tanstack/react-router";
import { NotBuiltYet } from "@/components/shared/NotBuiltYet";

export const Route = createFileRoute("/_shell/finance/")({
  head: () => ({ meta: [{ title: "Finance overview — Megalos Charis Inn" }] }),
  component: () => (
    <NotBuiltYet
      title="Finance overview"
      what="The finance overview will show today's takings, what is still owed and anything that needs a manager's attention."
    />
  ),
});
