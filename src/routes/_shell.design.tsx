import { createFileRoute } from "@tanstack/react-router";
import { KitchenSink } from "@/features/design/KitchenSink";

export const Route = createFileRoute("/_shell/design")({
  head: () => ({ meta: [{ title: "Design system — Megalos Charis Inn" }] }),
  component: KitchenSink,
});
