import { createFileRoute } from "@tanstack/react-router";
import { PriceListPage } from "@/features/extras/PriceListPage";

export const Route = createFileRoute("/_shell/extras")({
  head: () => ({
    meta: [
      { title: "Extras price list — Megalos Charis Inn" },
      { name: "description", content: "The extras reception can add to a guest's bill, and their prices." },
    ],
  }),
  component: PriceListPage,
});
