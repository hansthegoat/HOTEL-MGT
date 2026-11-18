import { createFileRoute } from "@tanstack/react-router";
import { NotBuiltYet } from "@/components/shared/NotBuiltYet";

export const Route = createFileRoute("/_shell/finance/reconciliation/")({
  head: () => ({ meta: [{ title: "Reconciliation — Megalos Charis Inn" }] }),
  component: () => (
    <NotBuiltYet
      title="Reconciliation"
      what="Reconciliation will match each day's recorded payments against what actually arrived, so the books can be closed."
    />
  ),
});
