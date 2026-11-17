import { createFileRoute } from "@tanstack/react-router";
import { TwoStepPage } from "@/features/auth/TwoStepPage";

export const Route = createFileRoute("/two-step")({
  head: () => ({
    meta: [
      { title: "Two-step sign-in — Serene Court" },
      { name: "description", content: "Enter the code from your authenticator app." },
    ],
  }),
  component: TwoStepPage,
});
