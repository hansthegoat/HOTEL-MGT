import { createFileRoute } from "@tanstack/react-router";
import { NotBuiltYet } from "@/components/shared/NotBuiltYet";

export const Route = createFileRoute("/_shell/finance/exceptions")({
  head: () => ({ meta: [{ title: "Finance exceptions — Megalos Charis Inn" }] }),
  component: () => (
    <NotBuiltYet
      title="Finance exceptions"
      what="This will flag payments and balances that do not add up, so they can be looked at."
    />
  ),
});
