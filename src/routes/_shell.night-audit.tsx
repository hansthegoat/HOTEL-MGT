import { createFileRoute } from "@tanstack/react-router";
import { NightAuditPage } from "@/features/night-audit/NightAuditPage";

export const Route = createFileRoute("/_shell/night-audit")({
  head: () => ({
    meta: [
      { title: "Night audit — Megalos Charis Inn" },
      { name: "description", content: "Close the business day: post room charges and review what needs a look." },
    ],
  }),
  component: NightAuditPage,
});
