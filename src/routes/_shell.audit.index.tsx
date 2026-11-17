import { createFileRoute } from "@tanstack/react-router";
import { NotBuiltYet } from "@/components/shared/NotBuiltYet";

export const Route = createFileRoute("/_shell/audit/")({
  head: () => ({ meta: [{ title: "Audit log — Megalos Charis Inn" }] }),
  component: () => (
    <NotBuiltYet
      title="Audit log"
      what="The audit log will show who changed what, and when."
    />
  ),
});
