import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Mail } from "lucide-react";
import { getStaff } from "@/lib/auth";
import type { Role } from "@/lib/operations";
import { formatCedis } from "@/lib/utils";
import { getBookingMessages, getBookingReceipts, isReceiptsNotOn } from "@/lib/api/receipts";
import { KIND_WORDS, mailStatusLine, type GuestMessage, type MailKind } from "@/lib/api/receipts-map";
import { MailLineView, ReceiptActions } from "./ReceiptActions";

const MONEY_ROLES: Role[] = ["Owner", "Manager", "Reception", "Finance/Admin"];
const OTHER_KINDS: MailKind[] = ["booking_confirmation", "deposit_request", "pre_arrival"];

const METHOD: Record<string, string> = { momo: "MoMo", card: "Card", bank_transfer: "Bank transfer" };

function allowed(): boolean {
  try {
    return getStaff().roles.some((r) => MONEY_ROLES.includes(r));
  } catch {
    return false;
  }
}

/** The newest message of each kind, in a fixed order. */
function newestPerKind(messages: readonly GuestMessage[]): GuestMessage[] {
  const out: GuestMessage[] = [];
  for (const kind of OTHER_KINDS) {
    const m = messages.filter((x) => x.kind === kind).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
    if (m) out.push(m);
  }
  return out;
}

/**
 * Under the booking's money: a receipt (Download / Email to guest) for each payment that has arrived, and where the
 * other guest emails stand (booking confirmation, deposit link, reminder). Shows nothing when there is nothing yet.
 */
export function BookingMail({ reservationId }: { reservationId: string }) {
  const ok = allowed();
  const receipts = useQuery({
    queryKey: ["reservation", reservationId, "receipts"],
    queryFn: () => getBookingReceipts(reservationId),
    enabled: ok,
    retry: false,
  });
  const messages = useQuery({
    queryKey: ["guest-messages", "booking", reservationId],
    queryFn: () => getBookingMessages(reservationId),
    enabled: ok,
    retry: false,
  });
  if (!ok) return null;

  const rows = receipts.data ?? [];
  const others = messages.data ? newestPerKind(messages.data) : [];
  const notOn = messages.isError && isReceiptsNotOn(messages.error);
  if (!rows.length && !others.length) return null;

  return (
    <div className="mt-5 grid gap-3 border-t border-border pt-5">
      {rows.length > 0 && (
        <>
          <h3 className="text-[15px] font-bold">Receipts</h3>
          {rows.map((r) => (
            <ReceiptActions
              key={r.paymentId}
              paymentId={r.paymentId}
              heading={
                <span className="num flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <span className="text-[17px] font-bold">{formatCedis(r.amount)}</span>
                  <span className="text-[14px] text-muted-foreground">
                    {METHOD[r.method] ?? r.method}
                    {r.at ? ` · ${format(parseISO(r.at), "d MMM, HH:mm")}` : ""}
                    {r.receiptNo ? ` · ${r.receiptNo}` : ""}
                  </span>
                </span>
              }
            />
          ))}
        </>
      )}
      {!notOn && others.length > 0 && (
        <>
          <h3 className="mt-2 flex items-center gap-2 text-[15px] font-bold">
            <Mail className="size-4 text-muted-foreground" aria-hidden /> Emails to the guest
          </h3>
          <ul className="grid gap-2">
            {others.map((m) => (
              <li key={m.id} className="rounded-xl bg-hover px-4 py-3">
                <p className="text-[14px] text-muted-foreground">{KIND_WORDS[m.kind]}</p>
                <MailLineView {...mailStatusLine(m)} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
