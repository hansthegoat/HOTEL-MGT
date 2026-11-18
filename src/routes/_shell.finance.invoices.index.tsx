import { createFileRoute } from "@tanstack/react-router";
import { NotBuiltYet } from "@/components/shared/NotBuiltYet";

export const Route = createFileRoute("/_shell/finance/invoices/")({
  head: () => ({ meta: [{ title: "Invoices — Megalos Charis Inn" }] }),
  component: () => (
    <NotBuiltYet
      title="Invoices"
      what="Invoices will list every guest invoice and let finance print or void them."
    />
  ),
});
