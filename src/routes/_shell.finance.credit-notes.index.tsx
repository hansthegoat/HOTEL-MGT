import { createFileRoute } from "@tanstack/react-router";
import { NotBuiltYet } from "@/components/shared/NotBuiltYet";

export const Route = createFileRoute("/_shell/finance/credit-notes/")({
  head: () => ({ meta: [{ title: "Credit notes — Megalos Charis Inn" }] }),
  component: () => (
    <NotBuiltYet
      title="Credit notes"
      what="Credit notes will record corrections to issued invoices."
    />
  ),
});
