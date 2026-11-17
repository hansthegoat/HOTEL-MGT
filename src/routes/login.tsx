import { createFileRoute } from "@tanstack/react-router";
import { LoginPage } from "@/features/auth/LoginPage";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Sign in — Megalos Charis Inn" },
      { name: "description", content: "Staff sign-in for the Megalos Charis Inn property management system." },
      { property: "og:title", content: "Sign in — Megalos Charis Inn" },
      { property: "og:description", content: "Staff sign-in for Megalos Charis Inn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LoginPage,
});
