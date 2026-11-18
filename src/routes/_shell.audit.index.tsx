import { createFileRoute } from "@tanstack/react-router";
import { AuditPage } from "@/features/audit/AuditPage";

export const Route = createFileRoute("/_shell/audit/")({
  head: () => ({
    meta: [
      { title: "Audit log — Megalos Charis Inn" },
      { name: "description", content: "Who changed what, and when. Read only." },
    ],
  }),
  component: AuditPage,
});
