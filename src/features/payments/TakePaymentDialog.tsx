import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Banknote, CreditCard, Smartphone, TriangleAlert, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TextSwap } from "@/components/motion/TextSwap";
import { useShake } from "@/components/motion/useShake";
import { useOnline, OFFLINE_REASON } from "@/hooks/use-online";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { cn, formatCedis } from "@/lib/utils";
import {
  needsOpenDrawer,
  paymentError,
  paymentsNotSwitchedOn,
  recordCashPayment,
  type CashPaymentResult,
} from "@/lib/api/payments";
import { checkAmount, cleanAmountInput } from "./amount";

type Step = "amount" | "confirm" | "done";

/** Draws the ring, then the tick. Reduced motion collapses the durations globally, so only the finished mark remains. */
function SuccessCheck() {
  return (
    <>
      <style>{`
        @keyframes pay-draw { from { stroke-dashoffset: var(--len); } to { stroke-dashoffset: 0; } }
        @keyframes pay-pop { 0% { transform: scale(0.9); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }
        .pay-check { animation: pay-pop 220ms cubic-bezier(0.23, 1, 0.32, 1) both; }
        .pay-ring { --len: 151; stroke-dasharray: 151; animation: pay-draw 420ms cubic-bezier(0.23, 1, 0.32, 1) 60ms both; }
        .pay-tick { --len: 34; stroke-dasharray: 34; animation: pay-draw 260ms cubic-bezier(0.23, 1, 0.32, 1) 340ms both; }
      `}</style>
      <svg className="pay-check size-20" viewBox="0 0 64 64" fill="none" aria-hidden>
        <circle cx="32" cy="32" r="30" fill="#e3f4ec" />
        <circle className="pay-ring" cx="32" cy="32" r="24" stroke="var(--verd)" strokeWidth="4" strokeLinecap="round" transform="rotate(-90 32 32)" />
        <path className="pay-tick" d="M21 33.5l8 8 14-16" stroke="var(--verd)" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </>
  );
}

function MethodTile({ icon: Icon, label, selected, disabled }: { icon: typeof Banknote; label: string; selected?: boolean; disabled?: boolean }) {
  return (
    <div
      role="radio"
      aria-checked={selected ? true : false}
      aria-disabled={disabled ? true : undefined}
      className={cn(
        "flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-center",
        selected ? "border-[var(--verd)] bg-[#e3f4ec] text-[var(--verd)]" : "border-border bg-card",
        disabled && "text-muted-foreground opacity-70",
      )}
    >
      <Icon className="size-6" strokeWidth={1.8} aria-hidden />
      <span className="text-[14px] font-bold">{label}</span>
    </div>
  );
}

const roomWords = (room: string) => (/^room\b/i.test(room) ? room : `Room ${room}`);

/**
 * Take a cash payment. Three steps in one dialog: how much, read it back, done.
 * Cash only: MoMo and card are shown but off until they come through Paystack.
 */
export function TakePaymentDialog({
  open,
  reservationId,
  guest,
  room,
  owed,
  onClose,
  onPaid,
}: {
  open: boolean;
  reservationId: string;
  guest: string;
  room?: string | undefined;
  /** What the guest still owes, in cedis. */
  owed: number;
  onClose: () => void;
  onPaid?: (result: CashPaymentResult) => void;
}) {
  const qc = useQueryClient();
  const online = useOnline();
  const once = useSingleFlight();
  const [shakeRef, shake] = useShake<HTMLDivElement>();
  const [step, setStep] = useState<Step>("amount");
  const [text, setText] = useState("");
  const [touched, setTouched] = useState(false);
  const requestId = useRef(crypto.randomUUID());
  const [result, setResult] = useState<CashPaymentResult>();

  const check = checkAmount(text, owed);
  const amount = check.ok ? check.value : 0;

  const pay = useMutation({
    mutationFn: () => recordCashPayment(reservationId, amount, requestId.current),
    retry: 0,
    onSuccess: (r) => {
      setResult(r);
      setStep("done");
      for (const key of [["reservation", reservationId], ["reservations"], ["guests"], ["operations"], ["payments"]]) {
        void qc.invalidateQueries({ queryKey: key });
      }
      onPaid?.(r);
    },
    onError: () => shake(),
  });

  // A fresh request id every time the dialog opens: a double tap repeats one id, a new payment gets a new one
  const { reset } = pay;
  useEffect(() => {
    if (open) {
      requestId.current = crypto.randomUUID();
      setStep("amount");
      setText("");
      setTouched(false);
      setResult(undefined);
      reset();
    }
  }, [open, reset]);

  const close = () => {
    if (pay.isPending) return;
    onClose();
  };

  const toConfirm = () => {
    setTouched(true);
    if (!check.ok) return shake();
    pay.reset();
    setStep("confirm");
  };

  const problem = pay.isError ? paymentError(pay.error) : undefined;
  const noDrawer = pay.isError && needsOpenDrawer(pay.error);
  const notOn = pay.isError && paymentsNotSwitchedOn(pay.error);
  const left = Math.round((owed - amount) * 100) / 100;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[94dvh] gap-0 overflow-y-auto p-0 sm:max-w-[480px]">
        {step === "done" && result ? (
          <div className="content-reveal min-w-0 px-6 pt-8 pb-6 text-center" aria-live="polite">
            <DialogHeader className="items-center">
              <div className="mb-2 grid place-items-center">
                <SuccessCheck />
              </div>
              <DialogTitle className="font-display text-[24px] font-bold">Payment recorded</DialogTitle>
              <DialogDescription>
                {formatCedis(result.amount)} cash from {guest}. Write this receipt number for the guest.
              </DialogDescription>
            </DialogHeader>
            <p className="font-display num mt-5 rounded-xl bg-hover px-4 py-3 text-[26px] font-extrabold tracking-[0.02em]">{result.receiptNo}</p>
            <p className="mt-4 text-[16px] font-semibold">
              {result.balance > 0 ? (
                <>
                  Still to pay: <span className="num">{formatCedis(result.balance)}</span>
                </>
              ) : (
                <span className="text-[var(--verd)]">Fully paid. Nothing more to pay.</span>
              )}
            </p>
            <Button size="lg" className="mt-6 w-full" onClick={onClose}>
              Done
            </Button>
          </div>
        ) : (
          <>
            <DialogHeader className="px-6 pt-6">
              <DialogTitle className="font-display text-[22px] font-bold">
                {step === "amount" ? "Take payment" : "Check before you save"}
              </DialogTitle>
              <DialogDescription>
                {step === "amount" ? "Record cash the guest is handing over now." : "Count the cash in your hand. Save only if it matches."}
              </DialogDescription>
            </DialogHeader>

            {step === "amount" ? (
              <div key="amount" className="min-w-0">
                <div className="surface-brand mx-6 mt-5 flex items-center gap-4 rounded-xl px-5 py-4">
                  <Wallet className="size-9 shrink-0" strokeWidth={1.7} aria-hidden />
                  <div className="min-w-0">
                    <span className="font-display block truncate text-[22px] leading-tight font-extrabold">{guest}</span>
                    {room && <span className="block truncate text-[14.5px] font-semibold text-muted-foreground">{room}</span>}
                    <span className="mt-1 block text-[14px] font-semibold text-muted-foreground">Still to pay</span>
                    <span className="font-display num block text-[34px] leading-tight font-extrabold tracking-[-0.02em]">{formatCedis(owed)}</span>
                  </div>
                </div>

                <form
                  className="space-y-4 px-6 pt-4 pb-6"
                  onSubmit={(e) => {
                    e.preventDefault();
                    toConfirm();
                  }}
                  noValidate
                >
                  <div>
                    <p id="pay-method" className="mb-2 text-[14px] font-bold">How is the guest paying?</p>
                    <div role="radiogroup" aria-labelledby="pay-method" className="grid grid-cols-3 gap-2">
                      <MethodTile icon={Banknote} label="Cash" selected />
                      <MethodTile icon={Smartphone} label="MoMo" disabled />
                      <MethodTile icon={CreditCard} label="Card" disabled />
                    </div>
                    <p className="mt-2 text-[13.5px] text-muted-foreground">Coming soon: paid on the guest&apos;s phone</p>
                  </div>

                  <div>
                    <label htmlFor="pay-amount" className="mb-1.5 block text-[14px] font-bold">
                      How much cash?
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-[26px] font-bold text-muted-foreground" aria-hidden>GH₵</span>
                      <input
                        id="pay-amount"
                        inputMode="decimal"
                        autoComplete="off"
                        value={text}
                        onChange={(e) => setText(cleanAmountInput(e.target.value))}
                        onBlur={() => text && setTouched(true)}
                        placeholder="0"
                        aria-invalid={touched && !check.ok}
                        aria-describedby="pay-amount-help"
                        className="font-display num h-16 w-0 min-w-0 flex-1 rounded-xl border border-input bg-card px-4 text-[32px] font-extrabold tracking-[-0.01em] outline-none placeholder:text-muted-foreground/50 focus-visible:border-[var(--verd)] focus-visible:ring-3 focus-visible:ring-[var(--verd)]/25 aria-[invalid=true]:border-[var(--danger)]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setText(String(owed));
                        setTouched(true);
                      }}
                      className="mt-2.5 inline-flex min-h-11 items-center rounded-full bg-[#e3f4ec] px-4 text-[15px] font-bold text-[var(--verd)] transition-[background-color,transform] duration-150 ease-out hover:bg-[#d3ecdf] active:scale-[0.97]"
                    >
                      Pay all {formatCedis(owed)}
                    </button>
                    <p
                      id="pay-amount-help"
                      role={touched && !check.ok ? "alert" : undefined}
                      className={cn("mt-2 min-h-5 text-[14px]", touched && !check.ok ? "font-semibold text-[var(--danger)]" : "text-muted-foreground")}
                    >
                      {touched && !check.ok ? check.message : "It can be less than the full amount."}
                    </p>
                  </div>

                  <div ref={shakeRef} className="grid grid-cols-[1fr_1.6fr] gap-2.5">
                    <Button type="button" size="lg" variant="outline" onClick={close}>
                      Cancel
                    </Button>
                    <Button type="submit" size="lg">
                      Continue
                    </Button>
                  </div>
                </form>
              </div>
            ) : (
              <div key="confirm" className="content-reveal min-w-0">
                {/* The read-back: amount, method, guest and room in one sentence */}
                <div className="surface-brand mx-6 mt-5 rounded-xl px-5 py-5">
                  <span className="text-[14px] font-semibold text-muted-foreground">You are taking</span>
                  <span className="font-display num mt-0.5 block text-[44px] leading-none font-extrabold tracking-[-0.02em]">{formatCedis(amount)}</span>
                  <p className="mt-3 text-[18px] leading-snug font-bold">
                    cash from {guest}
                    {room ? `, ${roomWords(room)}` : ""}
                  </p>
                  <p className="num mt-2 text-[14.5px] text-muted-foreground">
                    {left <= 0 ? "This pays the bill in full." : `Still to pay after this: ${formatCedis(left)}`}
                  </p>
                </div>

                {problem && (
                  <div className="mx-6 mt-3 grid gap-2.5">
                    <p role="alert" className="flex items-start gap-2 rounded-xl bg-[#fbe6e6] px-4 py-3 text-[14.5px] font-semibold text-[var(--danger)]">
                      <TriangleAlert className="mt-0.5 size-4.5 shrink-0" aria-hidden />
                      {problem}
                    </p>
                    {noDrawer && (
                      <Button asChild size="lg" variant="outline">
                        <Link to="/cash" onClick={onClose}>
                          <Wallet aria-hidden /> Go to My cash drawer
                        </Link>
                      </Button>
                    )}
                  </div>
                )}

                <div ref={shakeRef} className="grid grid-cols-[1fr_1.6fr] gap-2.5 px-6 pt-4 pb-6">
                  <Button type="button" size="lg" variant="outline" onClick={() => setStep("amount")} disabled={pay.isPending}>
                    <ArrowLeft aria-hidden /> Change
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    disabled={pay.isPending || !online || notOn || noDrawer || !check.ok}
                    onClick={() => once((done) => pay.mutate(undefined, { onSettled: done }))}
                  >
                    <TextSwap>{!online ? OFFLINE_REASON : pay.isPending ? "Saving…" : "I have the cash. Save"}</TextSwap>
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
