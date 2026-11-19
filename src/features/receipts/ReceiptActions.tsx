import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, Info, Loader2, Mail, MailPlus, Pencil, Receipt, TriangleAlert, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TextSwap } from "@/components/motion/TextSwap";
import { getStaff } from "@/lib/auth";
import type { Role } from "@/lib/operations";
import { cn } from "@/lib/utils";
import { friendlyError } from "@/lib/errors";
import { useOnline, OFFLINE_REASON } from "@/hooks/use-online";
import { useSingleFlight } from "@/hooks/use-single-flight";
import {
  RECEIPTS_NOT_ON_MESSAGE,
  getPaymentReceipt,
  getRefundReceipt,
  isReceiptsNotOn,
  openReceiptPdf,
  sendGuestEmail,
  updateGuestEmail,
} from "@/lib/api/receipts";
import {
  NO_EMAIL_LINE,
  checkTypedEmail,
  latestOf,
  mailStatusLine,
  sendWords,
  sendableEmail,
  type MailTone,
} from "@/lib/api/receipts-map";

const MONEY_ROLES: Role[] = ["Owner", "Manager", "Reception", "Finance/Admin"];
/** Who may change a guest's details (policy "Front office updates guests"). */
const EDIT_ROLES: Role[] = ["Owner", "Manager", "Reception"];
const WATCH_MS = 90_000;

function myRoles(): Role[] {
  try {
    return getStaff().roles;
  } catch {
    return [];
  }
}

export const TONE: Record<MailTone, { icon: LucideIcon; cls: string }> = {
  good: { icon: CheckCircle2, cls: "text-[var(--verd)]" },
  wait: { icon: Mail, cls: "text-[var(--ochre-ink)]" },
  bad: { icon: TriangleAlert, cls: "text-[var(--danger)]" },
  quiet: { icon: Info, cls: "text-muted-foreground" },
};

export function MailLineView({ tone, text, busy }: { tone: MailTone; text: string; busy?: boolean }) {
  const Icon = busy ? Loader2 : TONE[tone].icon;
  return (
    <p role="status" className={cn("flex items-start gap-2 text-[15px] font-semibold", TONE[tone].cls)}>
      <Icon className={cn("mt-0.5 size-5 shrink-0", busy && "animate-spin")} aria-hidden />
      <span className="min-w-0 break-words">{text}</span>
    </p>
  );
}

/**
 * The receipt for one payment (or one refund): Download, Email to guest / Send again, and where the email stands
 * ("Emailed to a…@gmail.com at 14:32"). Reception can add or fix the guest's email and send in one step.
 * Shows nothing to people who do not handle money. Never moves money.
 */
export function ReceiptActions({
  paymentId,
  refundId,
  heading,
  className,
}: {
  paymentId?: string | undefined;
  refundId?: string | undefined;
  /** Replaces the default "Receipt MCI-000123" heading (e.g. with the amount and date). */
  heading?: ReactNode;
  className?: string;
}) {
  const roles = myRoles();
  const allowed = roles.some((r) => MONEY_ROLES.includes(r));
  const canEdit = roles.some((r) => EDIT_ROLES.includes(r));
  const online = useOnline();
  const once = useSingleFlight();
  const qc = useQueryClient();
  const id = refundId ?? paymentId ?? "";
  const key = ["receipt", refundId ? "refund" : "payment", id];
  const [watchUntil, setWatchUntil] = useState(() => Date.now() + WATCH_MS);
  const [editing, setEditing] = useState(false);
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string>();

  const q = useQuery({
    queryKey: key,
    queryFn: () => (refundId ? getRefundReceipt(refundId) : getPaymentReceipt(paymentId!)),
    enabled: allowed && Boolean(id),
    retry: (n, e) => !isReceiptsNotOn(e) && n < 1,
    refetchInterval: (query) => {
      const m = query.state.data ? latestOf(query.state.data.messages) : undefined;
      const busy = !m || m.status === "queued" || m.status === "sending";
      return busy && Date.now() < watchUntil ? 3000 : false;
    },
  });

  useEffect(() => setProblem(undefined), [editing]);

  const download = useMutation({
    mutationFn: () => openReceiptPdf(refundId ? { refundId } : { paymentId: paymentId! }),
    onSuccess: ({ url }) => {
      // The link asks the browser to download the file, so the app stays where it is.
      window.location.assign(url);
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error("Could not open the receipt", { description: isReceiptsNotOn(e) ? RECEIPTS_NOT_ON_MESSAGE : friendlyError(e) }),
  });

  const send = useMutation({
    mutationFn: async (newEmail?: string) => {
      if (newEmail && q.data?.guestId) await updateGuestEmail(q.data.guestId, newEmail);
      return sendGuestEmail(refundId ? { kind: "refund_receipt", refundId } : { kind: "receipt", paymentId: paymentId! });
    },
    onSuccess: (r) => {
      setEditing(false);
      setTyped("");
      setWatchUntil(Date.now() + WATCH_MS);
      if (r.status === "sent") toast.success("Receipt emailed to the guest");
      else if (r.status === "no_email") toast.info(NO_EMAIL_LINE);
      else if (r.status === "failed") toast.error("The email did not go. You can try again.");
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ["guest-messages"] });
      void qc.invalidateQueries({ queryKey: ["reservation"] });
    },
    onError: (e) => setProblem(isReceiptsNotOn(e) ? RECEIPTS_NOT_ON_MESSAGE : friendlyError(e)),
  });

  if (!allowed || !id) return null;

  if (q.isError) {
    return (
      <div className={cn("rounded-xl border border-border p-4", className)}>
        <MailLineView tone="quiet" text={isReceiptsNotOn(q.error) ? RECEIPTS_NOT_ON_MESSAGE : "Couldn't load the receipt details."} />
        {!isReceiptsNotOn(q.error) && (
          <Button variant="outline" size="lg" className="mt-3 w-full sm:w-auto" onClick={() => q.refetch()}>
            Try again
          </Button>
        )}
      </div>
    );
  }

  const data = q.data;
  const latest = data ? latestOf(data.messages) : undefined;
  const hasEmail = Boolean(sendableEmail(data?.guestEmail));
  const line = data && !hasEmail && (!latest || latest.status !== "sent")
    ? { tone: "wait" as const, text: NO_EMAIL_LINE, busy: false }
    : mailStatusLine(latest);
  const busy = send.isPending || line.busy;
  const offline = !online;

  const submitTyped = () => {
    const c = checkTypedEmail(typed);
    if (!c.ok) return setProblem(c.reason);
    setProblem(undefined);
    once((done) => send.mutate(c.email, { onSettled: done }));
  };

  return (
    <div className={cn("rounded-xl border border-border p-4", className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {heading ?? (
          <span className="num inline-flex items-center gap-2 text-[16px] font-bold">
            <Receipt className="size-5 text-muted-foreground" strokeWidth={1.9} aria-hidden />
            {refundId ? "Refund receipt" : "Receipt"} {data?.receiptNo}
          </span>
        )}
      </div>

      <div className="mt-2 min-h-6">{q.isPending ? <MailLineView tone="quiet" text="Checking the receipt…" busy /> : <MailLineView {...line} />}</div>

      {!editing && (
        <div className="mt-3 grid gap-2.5 sm:flex sm:flex-wrap [&>*]:w-full sm:[&>*]:w-auto">
          <Button
            type="button"
            size="lg"
            variant="outline"
            disabled={download.isPending || offline || q.isPending}
            onClick={() => once((done) => download.mutate(undefined, { onSettled: done }))}
          >
            {download.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
            <TextSwap>{download.isPending ? "Opening…" : "Download"}</TextSwap>
          </Button>
          {hasEmail ? (
            <Button
              type="button"
              size="lg"
              variant="outline"
              disabled={busy || offline || q.isPending}
              onClick={() => once((done) => send.mutate(undefined, { onSettled: done }))}
            >
              <Mail aria-hidden />
              <TextSwap>{send.isPending ? "Sending…" : sendWords(latest)}</TextSwap>
            </Button>
          ) : (
            canEdit && (
              <Button type="button" size="lg" variant="outline" disabled={offline || q.isPending} onClick={() => setEditing(true)}>
                <MailPlus aria-hidden /> Add email and send
              </Button>
            )
          )}
          {hasEmail && canEdit && (
            <Button type="button" size="lg" variant="ghost" disabled={busy || offline} onClick={() => { setTyped(data?.guestEmail ?? ""); setEditing(true); }}>
              <Pencil aria-hidden /> Change email
            </Button>
          )}
        </div>
      )}

      {!editing && !hasEmail && !canEdit && data && (
        <p className="mt-2 text-[14px] text-muted-foreground">Ask reception to add the guest's email.</p>
      )}
      {!editing && offline && <p className="mt-2 text-[14px] text-muted-foreground">{OFFLINE_REASON}</p>}

      {editing && (
        <form
          className="mt-3 grid gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            submitTyped();
          }}
        >
          <label htmlFor={`guest-email-${id}`} className="text-[14px] font-semibold">
            Guest's email{data?.guestName ? ` (${data.guestName})` : ""}
          </label>
          <Input
            id={`guest-email-${id}`}
            type="email"
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="ama@gmail.com"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            aria-invalid={Boolean(problem)}
            className="h-12 text-[16px]"
          />
          <p className="text-[13.5px] text-muted-foreground">This is saved on the guest's details, then the receipt is sent.</p>
          <div className="grid grid-cols-[1fr_1.6fr] gap-2.5">
            <Button type="button" size="lg" variant="outline" disabled={send.isPending} onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button type="submit" size="lg" disabled={send.isPending || offline}>
              <TextSwap>{send.isPending ? "Sending…" : "Save and send"}</TextSwap>
            </Button>
          </div>
        </form>
      )}
      {problem && (
        <p role="alert" className="mt-2 text-[14px] font-semibold text-[var(--danger)]">
          {problem}
        </p>
      )}
    </div>
  );
}
