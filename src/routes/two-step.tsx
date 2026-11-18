import { createFileRoute } from "@tanstack/react-router";
import { TwoStepPage } from "@/features/auth/TwoStepPage";

export const Route = createFileRoute("/two-step")({
  validateSearch: (s: Record<string, unknown>): { redirect?: string } =>
    typeof s["redirect"] === "string" ? { redirect: s["redirect"] } : {},
  head: () => ({
    meta: [
      { title: "Two-step sign-in — Megalos Charis Inn" },
      { name: "description", content: "Enter the code from your authenticator app." },
    ],
  }),
  component: TwoStepPage,
});
