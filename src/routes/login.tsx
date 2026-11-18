import { createFileRoute } from "@tanstack/react-router";
import { LoginPage } from "@/features/auth/LoginPage";

export const Route = createFileRoute("/login")({
  // Where to go after sign-in, and why the person is here (signed out for being idle)
  validateSearch: (s: Record<string, unknown>): { redirect?: string; reason?: "idle" } => ({
    ...(typeof s["redirect"] === "string" ? { redirect: s["redirect"] } : {}),
    ...(s["reason"] === "idle" ? { reason: "idle" as const } : {}),
  }),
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
