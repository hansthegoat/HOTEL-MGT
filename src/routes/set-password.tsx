import { createFileRoute } from "@tanstack/react-router";
import { SetPasswordPage } from "@/features/auth/SetPasswordPage";

export const Route = createFileRoute("/set-password")({
  head: () => ({
    meta: [
      { title: "Set your password — Serene Court" },
      { name: "description", content: "Choose a password for your Serene Court staff account." },
    ],
  }),
  component: SetPasswordPage,
});
