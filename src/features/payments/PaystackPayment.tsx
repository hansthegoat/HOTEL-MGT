import { useEffect, useRef, useState } from "react";
import { SuccessCheck } from "@/components/motion/SuccessCheck";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Smartphone, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn, formatCedis } from "@/lib/utils";
import { friendlyError } from "@/lib/errors";
import { getPaymentState, submitPaystackOtp, paymentError, type PaystackStart } from "@/lib/api/payments";
import { ReceiptActions } from "@/features/receipts/ReceiptActions";
import { DepositLinkMail } from "@/features/receipts/DepositLinkMail";
import { WATCH_EVERY_MS, WATCH_FOR_MS, paymentLinkMessage, formatGhanaPhone, type StartState } from "@/lib/api/paystack-map";

/** Draws a QR code for a link in the browser (nothing is sent anywhere). */
function useQr(link: string | undefined) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let live = true;
    if (!link) return;
    void import("qrcode")
      .then((m) => m.toDataURL(link, { margin: 1, width: 240, color: { dark: "#0f1f3d", light: "#ffffff" } }))
      .then((url) => live && setSrc(url))
      .catch(() => live && setSrc(undefined));
    return () => {
      live = false;
    };
  }, [link]);
  return src;
}

function CopyButton({ text, label, done }: { text: string; label: string; done: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      className="w-full"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setCopied(false), 2000);
        });
      }}
    >
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? done : label}
    </Button>
  );
}

/** A quiet pulse around the phone. Reduced motion collapses it globally. */
function PhonePulse() {
  return (
    <>
      <style>{`
        @keyframes pay-ring-out { 0% { transform: scale(0.85); opacity: 0.55; } 100% { transform: scale(1.5); opacity: 0; } }
        .pay-ring-out { animation: pay-ring-out 1800ms cubic-bezier(0.23, 1, 0.32, 1) infinite; }
      `}</style>
      <span className="relative grid size-16 place-items-center" aria-hidden>
        <span className="pay-ring-out absolute inset-0 rounded-full bg-[var(--verd)]/25" />
        <span className="relative grid size-16 place-items-center rounded-full bg-[#e3f4ec] text-[var(--verd)]">
          <Smartphone className="size-8" strokeWidth={1.7} />
        </span>
      </span>
    </>
  );
}

const watchKeys = [["reservation"], ["reservations"], ["guests"], ["operations"], ["payments"]];

/**
 * After a Paystack payment has been started: shows what the guest has to do and WATCHES the payment row every few seconds.
 * It never marks anything paid. The row only changes when Paystack's verified message reaches the webhook.
 *  - MoMo: "Ask the guest to approve the prompt on their phone".
 *  - Card or deposit link: QR code, link and a message to send.
 */
export function PaystackPayment({
  start,
  guest,
  phone,
  networkLabel,
  onPaid,
  onGiveUp,
  onTryAgain,
}: {
  start: PaystackStart;
  guest: string;
  phone?: string | undefined;
  networkLabel?: string | undefined;
  /** Called once when the payment is confirmed. */
  onPaid?: (receiptNo: string) => void;
  /** "Close" on the final screens. */
  onGiveUp: () => void;
  /** "Try again" after a failure or a timeout. */
  onTryAgain?: (() => void) | undefined;
}) {
  const qc = useQueryClient();
  const [state, setState] = useState<StartState>(start.state);
  const [expired, setExpired] = useState(false);
  const [otp, setOtp] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpError, setOtpError] = useState<string>();
  const qr = useQr(start.link);
  const paidSent = useRef(false);

  useEffect(() => {
    const t = window.setTimeout(() => setExpired(true), WATCH_FOR_MS);
    return () => window.clearTimeout(t);
  }, []);

  const alreadyDone = state === "paid" || state === "failed";
  const watch = useQuery({
    queryKey: ["payment-state", start.paymentId],
    queryFn: () => getPaymentState(start.paymentId),
    enabled: !!start.paymentId && !alreadyDone,
    refetchInterval: (q) => (q.state.data && q.state.data.status !== "pending") || expired ? false : WATCH_EVERY_MS,
    refetchIntervalInBackground: false,
    retry: 1,
  });

  const row = watch.data?.status;
  const paid = state === "paid" || row === "confirmed";
  const failed = state === "failed" || row === "failed";
  const receipt = watch.data?.receiptNo || start.receiptNo;

  useEffect(() => {
    if (paid && !paidSent.current) {
      paidSent.current = true;
      for (const key of watchKeys) void qc.invalidateQueries({ queryKey: key });
      onPaid?.(receipt);
    }
  }, [paid, qc, onPaid, receipt]);

  const sendOtp = async () => {
    if (!otp.trim() || otpBusy) return;
    setOtpBusy(true);
    setOtpError(undefined);
    try {
      const next = await submitPaystackOtp(start.reference, otp);
      setState(next === "needs_code" ? "needs_code" : next === "failed" ? "failed" : "waiting");
      if (next === "needs_code") setOtpError("That code was not accepted. Check it and try again.");
      else setOtp("");
    } catch (e) {
      setOtpError(paymentError(e));
    } finally {
      setOtpBusy(false);
    }
  };

  if (paid) {
    return (
      <div className="content-reveal text-center" aria-live="polite">
        <SuccessCheck size={72} className="mx-auto mb-3" />
        <p className="font-display text-[22px] font-bold text-[var(--verd)]">Paid</p>
        <p className="mt-1 text-[15px] text-muted-foreground">{formatCedis(start.amount)} from {guest} has arrived. The bill is updated.</p>
        {receipt && <p className="font-display num mt-4 rounded-xl bg-hover px-4 py-3 text-[26px] font-extrabold tracking-[0.02em]">{receipt}</p>}
        {start.paymentId && <ReceiptActions paymentId={start.paymentId} className="mt-4 text-left" />}
        <Button size="lg" className="mt-5 w-full" onClick={onGiveUp}>Done</Button>
      </div>
    );
  }

  if (failed || expired) {
    const reason = failed
      ? watch.data?.failureReason || "The payment did not go through. The guest was not charged."
      : "Nothing has arrived yet. If the guest approves later, the bill will still update by itself.";
    return (
      <div className="content-reveal text-center" aria-live="polite">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-[#fbe6e6] text-[var(--danger)]" aria-hidden>
          <TriangleAlert className="size-7" strokeWidth={1.8} />
        </span>
        <p className="font-display mt-3 text-[20px] font-bold">{failed ? "The payment did not go through" : "Still waiting for the guest"}</p>
        <p className="mx-auto mt-1 max-w-[36ch] text-[15px] text-muted-foreground">{reason}</p>
        <div className={cn("mt-5 grid gap-2.5", onTryAgain ? "grid-cols-[1fr_1.6fr]" : "grid-cols-1")}>
          <Button type="button" size="lg" variant="outline" onClick={onGiveUp}>Close</Button>
          {onTryAgain && <Button type="button" size="lg" onClick={onTryAgain}>Try again</Button>}
        </div>
      </div>
    );
  }

  // Waiting
  if (start.link) {
    const message = paymentLinkMessage({ guest, amount: start.amount, link: start.link });
    return (
      <div className="content-reveal min-w-0" aria-live="polite">
        <div className="flex justify-center">
          {qr ? (
            <img src={qr} alt={`QR code to pay ${formatCedis(start.amount)}`} width={200} height={200} className="size-[200px] rounded-xl border border-border bg-white p-2" />
          ) : (
            <div className="size-[200px] rounded-xl border border-border bg-hover" aria-hidden />
          )}
        </div>
        <p className="mt-3 text-center text-[14.5px] text-muted-foreground">The guest scans this with their phone camera, or you send them the link.</p>
        <p className="num mt-3 truncate rounded-xl bg-hover px-3 py-2.5 text-[13.5px] font-semibold" title={start.link}>{start.link}</p>
        <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
          <CopyButton text={start.link} label="Copy link" done="Link copied" />
          <CopyButton text={message} label="Copy message" done="Message copied" />
        </div>
        <p className="mt-3 rounded-xl bg-hover px-3 py-2.5 text-[14px] leading-snug text-muted-foreground">{message}</p>
        {start.paymentId && <DepositLinkMail paymentId={start.paymentId} />}
        <p role="status" className="mt-4 flex items-center justify-center gap-2 text-[15px] font-semibold text-muted-foreground">
          <span className="size-2 animate-pulse rounded-full bg-[var(--verd)]" aria-hidden /> Waiting for payment…
        </p>
        <Button type="button" size="lg" variant="outline" className="mt-3 w-full" onClick={onGiveUp}>Close</Button>
        <p className="mt-2 text-center text-[13px] text-muted-foreground">You can close this. The bill updates by itself when the guest pays.</p>
      </div>
    );
  }

  return (
    <div className="content-reveal text-center" aria-live="polite">
      <div className="mb-3 grid place-items-center"><PhonePulse /></div>
      {state === "needs_code" ? (
        <>
          <p className="font-display text-[20px] font-bold">Enter the code the guest received</p>
          <p className="mx-auto mt-1 max-w-[36ch] text-[15px] text-muted-foreground">{start.displayText || "Paystack asked for a code. The guest gets it on their phone."}</p>
          <form
            className="mx-auto mt-4 flex max-w-[320px] gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void sendOtp();
            }}
          >
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 8))}
              aria-label="Code the guest received"
              aria-invalid={!!otpError}
              className="num h-12 w-0 min-w-0 flex-1 rounded-xl border border-input bg-card px-4 text-center text-[20px] font-extrabold tracking-[0.2em] outline-none focus-visible:border-[var(--verd)] focus-visible:ring-3 focus-visible:ring-[var(--verd)]/25"
            />
            <Button type="submit" size="lg" disabled={otpBusy || !otp}>{otpBusy ? "Sending…" : "Send"}</Button>
          </form>
          {otpError && <p role="alert" className="mt-2 text-[14px] font-semibold text-[var(--danger)]">{otpError}</p>}
        </>
      ) : (
        <>
          <p className="font-display text-[20px] font-bold">Waiting for the guest to approve on their phone…</p>
          <p className="mx-auto mt-1 max-w-[36ch] text-[15px] text-muted-foreground">
            {start.displayText || `Ask ${guest.split(" ")[0] ?? "the guest"} to approve the prompt${networkLabel ? ` from ${networkLabel}` : ""} on ${phone ? formatGhanaPhone(phone) : "their phone"} and enter their MoMo PIN.`}
          </p>
        </>
      )}
      {watch.isError && <p className="mt-3 text-[14px] text-muted-foreground">{friendlyError(watch.error)} Still trying.</p>}
      <p className="num mt-4 text-[17px] font-bold">{formatCedis(start.amount)}</p>
      <Button type="button" size="lg" variant="outline" className="mt-4 w-full" onClick={onGiveUp}>Close</Button>
      <p className="mt-2 text-[13px] text-muted-foreground">You can close this. The bill updates by itself when the guest approves.</p>
    </div>
  );
}
