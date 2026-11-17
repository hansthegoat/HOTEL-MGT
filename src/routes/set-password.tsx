import { createFileRoute } from "@tanstack/react-router";
import { SetPasswordPage } from "@/features/auth/SetPasswordPage";

export const Route = createFileRoute("/set-password")({
  head: () => ({
    meta: [
      { title: "Set your password — Megalos Charis Inn" },
      { name: "description", content: "Choose a password for your Megalos Charis Inn staff account." },
    ],
  }),
  component: SetPasswordPage,
});
