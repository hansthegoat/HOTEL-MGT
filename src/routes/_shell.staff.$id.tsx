import { createFileRoute } from "@tanstack/react-router";
import { NotBuiltYet } from "@/components/shared/NotBuiltYet";

export const Route = createFileRoute("/_shell/staff/$id")({
  head: () => ({ meta: [{ title: "Staff member — Megalos Charis Inn" }] }),
  component: () => (
    <NotBuiltYet
      title="Staff member"
      what="A staff member's profile, role and access will be managed here."
    />
  ),
});
