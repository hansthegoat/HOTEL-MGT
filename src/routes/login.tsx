import { createFileRoute } from "@tanstack/react-router";
import { LoginPage } from "@/features/auth/LoginPage";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Sign in — Serene Court" },
      { name: "description", content: "Staff sign-in for the Serene Court property management system." },
      { property: "og:title", content: "Sign in — Serene Court" },
      { property: "og:description", content: "Staff sign-in for Serene Court." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LoginPage,
});
