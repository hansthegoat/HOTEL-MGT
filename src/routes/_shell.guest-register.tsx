import { createFileRoute } from "@tanstack/react-router";
import { GuestRegisterPage } from "@/features/guest-id/GuestRegisterPage";

export const Route = createFileRoute("/_shell/guest-register")({
  head: () => ({
    meta: [
      { title: "Guest register — Megalos Charis Inn" },
      { name: "description", content: "Every check-in with the guest's ID, printable for the authorities." },
    ],
  }),
  component: GuestRegisterPage,
});
