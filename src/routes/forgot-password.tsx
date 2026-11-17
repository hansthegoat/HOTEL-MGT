import { createFileRoute } from "@tanstack/react-router";
import { ForgotPasswordPage } from "@/features/auth/ForgotPasswordPage";

export const Route = createFileRoute("/forgot-password")({
  head: () => ({
    meta: [
      { title: "Forgot password — Megalos Charis Inn" },
      { name: "description", content: "Reset your Megalos Charis Inn staff password." },
    ],
  }),
  component: ForgotPasswordPage,
});
