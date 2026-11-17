import { createFileRoute } from "@tanstack/react-router";
import { CashShiftsPage } from "@/features/cash/CashShiftsPage";

export const Route = createFileRoute("/_shell/cash/shifts")({
  head: () => ({
    meta: [
      { title: "Cash shifts — Megalos Charis Inn" },
      { name: "description", content: "Review every cash shift and its count difference." },
    ],
  }),
  component: CashShiftsPage,
});
