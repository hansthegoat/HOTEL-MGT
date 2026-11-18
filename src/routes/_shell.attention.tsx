import { createFileRoute } from "@tanstack/react-router";
import { AttentionPage } from "@/features/attention/AttentionPage";

export const Route = createFileRoute("/_shell/attention")({
  head: () => ({
    meta: [
      { title: "Needs your attention — Megalos Charis Inn" },
      { name: "description", content: "Every exception the owner should know about, in one list." },
    ],
  }),
  component: AttentionPage,
});
