import { createFileRoute } from "@tanstack/react-router";
import { OutstandingPage } from "@/features/finance/OutstandingPage";

export const Route = createFileRoute("/_shell/finance/outstanding")({
  head: () => ({ meta: [{ title: "Still owed — Megalos Charis Inn" }] }),
  component: OutstandingPage,
});
