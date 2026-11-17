import { createFileRoute } from "@tanstack/react-router";
import { CashDrawerPage } from "@/features/cash/CashDrawerPage";

export const Route = createFileRoute("/_shell/cash/")({
  head: () => ({
    meta: [
      { title: "My cash drawer — Megalos Charis Inn" },
      { name: "description", content: "Open your shift, take cash and close with a blind count." },
    ],
  }),
  component: CashDrawerPage,
});
