import { createFileRoute } from "@tanstack/react-router";
import { ReconciliationPage } from "@/features/reconciliation/ReconciliationPage";

export const Route = createFileRoute("/_shell/finance/reconciliation/")({
  head: () => ({ meta: [{ title: "Paystack payouts — Megalos Charis Inn" }] }),
  component: ReconciliationPage,
});
