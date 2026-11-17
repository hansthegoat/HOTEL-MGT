import { createFileRoute } from "@tanstack/react-router";
import { NotBuiltYet } from "@/components/shared/NotBuiltYet";

export const Route = createFileRoute("/_shell/finance/outstanding")({
  head: () => ({ meta: [{ title: "Outstanding balances — Megalos Charis Inn" }] }),
  component: () => (
    <NotBuiltYet
      title="Outstanding balances"
      what="This will list guests who still owe money, oldest first."
    />
  ),
});
