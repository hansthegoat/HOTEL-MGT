import { createFileRoute } from "@tanstack/react-router";
import { LoginPage } from "@/features/auth/LoginPage";
import { SIGNED_OUT_REASONS, type SignedOutReason } from "@/features/account/quick-lock";

export const Route = createFileRoute("/login")({
  // Where to go after sign-in, and why the person is here (idle, too many wrong PINs, the once-a-day sign-in)
  validateSearch: (s: Record<string, unknown>): { redirect?: string; reason?: SignedOutReason } => ({
    ...(typeof s["redirect"] === "string" ? { redirect: s["redirect"] } : {}),
    ...(SIGNED_OUT_REASONS.includes(s["reason"] as SignedOutReason) ? { reason: s["reason"] as SignedOutReason } : {}),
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
