import { createFileRoute } from "@tanstack/react-router";
import { FinanceHome } from "@/features/finance/FinanceHome";

export const Route = createFileRoute("/_shell/finance/")({
  head: () => ({ meta: [{ title: "Money — Megalos Charis Inn" }] }),
  component: FinanceHome,
});
