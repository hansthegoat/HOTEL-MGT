import { createFileRoute } from "@tanstack/react-router";
import { NotBuiltYet } from "@/components/shared/NotBuiltYet";

export const Route = createFileRoute("/_shell/settings")({
  head: () => ({ meta: [{ title: "Settings — Megalos Charis Inn" }] }),
  component: () => (
    <NotBuiltYet
      title="Settings"
      what="Settings will hold the rooms, rates and hotel details the owner manages."
    />
  ),
});
