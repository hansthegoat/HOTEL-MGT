import { createFileRoute } from "@tanstack/react-router";
import { AttentionPage } from "@/features/attention/AttentionPage";

const MONEY = ["money"] as const;

/** The finance-scoped part of the owner's attention list: every money item, from the same sources. */
function ExceptionsPage() {
  return (
    <AttentionPage
      title="Things that don't add up"
      intro="Payouts that do not match, money still owed, refunds stuck, failed or late-night payments, and room charges the night audit skipped. Tap Seen once you have looked."
      only={MONEY}
    />
  );
}

export const Route = createFileRoute("/_shell/finance/exceptions")({
  head: () => ({ meta: [{ title: "Finance exceptions — Megalos Charis Inn" }] }),
  component: ExceptionsPage,
});
