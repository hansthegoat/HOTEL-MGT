import { createFileRoute } from "@tanstack/react-router";
import { RefundsPage } from "@/features/refunds/RefundsPage";

export const Route = createFileRoute("/_shell/finance/refunds/")({
  head: () => ({ meta: [{ title: "Refunds — Megalos Charis Inn" }] }),
  component: RefundsPage,
});
