import { createFileRoute } from "@tanstack/react-router";
import { ForgotPasswordPage } from "@/features/auth/ForgotPasswordPage";

export const Route = createFileRoute("/forgot-password")({
  head: () => ({
    meta: [
      { title: "Forgot password — Serene Court" },
      { name: "description", content: "Reset your Serene Court staff password." },
    ],
  }),
  component: ForgotPasswordPage,
});
