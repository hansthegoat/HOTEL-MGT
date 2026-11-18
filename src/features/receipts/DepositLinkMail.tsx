import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { latestOf, mailStatusLine, toGuestMessage } from "@/lib/api/receipts-map";
import { MailLineView } from "./ReceiptActions";

/**
 * Under a deposit payment link: whether the link also went to the guest by email ("Emailed to a…@gmail.com at 14:32",
 * or "No email on file — add one to send"). Nothing at all for other links, or before guest emails are switched on.
 */
export function DepositLinkMail({ paymentId }: { paymentId: string }) {
  const [until] = useState(() => Date.now() + 60_000);
  const q = useQuery({
    queryKey: ["guest-messages", "deposit", paymentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("guest_messages")
        .select("id, kind, status, to_email, last_error, attempts, sent_at, created_at, updated_at, requested_by_name")
        .eq("payment_id", paymentId)
        .eq("kind", "deposit_request");
      if (error) return [];
      return (data ?? []).map((r) => toGuestMessage(r as Record<string, unknown>));
    },
    retry: false,
    refetchInterval: (query) => {
      const m = query.state.data ? latestOf(query.state.data) : undefined;
      return (!m || m.status === "queued" || m.status === "sending") && Date.now() < until ? 3000 : false;
    },
  });
  const m = q.data ? latestOf(q.data) : undefined;
  if (!m) return null;
  return (
    <div className="mt-3 rounded-xl border border-border px-3 py-2.5">
      <MailLineView {...mailStatusLine(m)} />
    </div>
  );
}
