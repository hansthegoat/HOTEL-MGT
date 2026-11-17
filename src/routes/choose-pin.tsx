import { createFileRoute } from "@tanstack/react-router";
import { ChoosePinPage } from "@/features/screen-lock/ChoosePinPage";

export const Route = createFileRoute("/choose-pin")({
  head: () => ({
    meta: [
      { title: "Choose your PIN — Megalos Charis Inn" },
      { name: "description", content: "Pick a PIN to unlock the screen." },
    ],
  }),
  component: ChoosePinPage,
});
