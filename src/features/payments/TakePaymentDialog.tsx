import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { ArrowLeft, CreditCard, Landmark, Smartphone, TriangleAlert, Wallet, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TextSwap } from "@/components/motion/TextSwap";
import { useShake } from "@/components/motion/useShake";
import { useOnline, OFFLINE_REASON } from "@/hooks/use-online";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { cn, formatCedis } from "@/lib/utils";
import { getStaff } from "@/lib/auth";
import {
  bankTransfersNotSwitchedOn,
  isPaystackNotConnected,
  paymentError,
  recordBankTransfer,
  startPaystackPayment,
  type BankTransferResult,
  type PaystackStart,
} from "@/lib/api/payments";
import { NETWORKS, formatGhanaPhone, guessNetwork, networkLabel, normalizeGhanaPhone, type Network } from "@/lib/api/paystack-map";
import { PaystackPayment } from "./PaystackPayment";
import { checkAmount, checkBankReference, checkCompanyName, checkPaidOn, cleanAmountInput } from "./amount";

type Step = "amount" | "confirm" | "paystack" | "watch" | "done";
type Method = "momo" | "card" | "bank";

/** Bank transfers are recorded by the people who check the bank statement, never by reception. */
const BANK_ROLES = ["Owner", "Manager", "Finance/Admin"];
function canRecordBankTransfer(): boolean {
  try {
    return getStaff().roles.some((r) => BANK_ROLES.includes(r));
  } catch {
    return false;
  }
}

const METHOD_WORDS: Record<Method, string> = { momo: "MoMo", card: "card", bank: "bank transfer" };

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

function MethodTile({ icon: Icon, label, selected, onSelect }: { icon: LucideIcon; label: string; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-center transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.97]",
        selected ? "border-[var(--verd)] bg-[#e3f4ec] text-[var(--verd)]" : "border-border bg-card hover:bg-hover",
      )}
    >
      <Icon className="size-6" strokeWidth={1.8} aria-hidden />
      <span className="text-[14px] font-bold">{label}</span>
    </button>
  );
}

const FIELD =
  "h-12 w-full min-w-0 rounded-xl border border-input bg-card px-4 text-[16px] font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground/60 focus-visible:border-[var(--verd)] focus-visible:ring-3 focus-visible:ring-[var(--verd)]/25 aria-[invalid=true]:border-[var(--danger)]";

const roomWords = (room: string) => (/^room\b/i.test(room) ? room : `Room ${room}`);
const prettyDate = (iso: string) => {
  try {
    return format(parseISO(iso), "d MMM yyyy");
  } catch {
    return iso;
  }
};

/**
 * Take a payment. Steps in one dialog: how much, read it back, done.
 * The inn is cashless. MoMo and card will go through Paystack (not connected yet: after the read-back the dialog says
 * so and records nothing). Bank transfer, for companies, is recorded as pending and confirmed by a second person.
 */
export function TakePaymentDialog({
  open,
  reservationId,
  guest,
  room,
  owed,
  onClose,
  onRecorded,
  allowBankTransfer,
  phone: guestPhone,
}: {
  open: boolean;
  reservationId: string;
  guest: string;
  room?: string | undefined;
  /** What the guest still owes, in cedis. */
  owed: number;
  onClose: () => void;
  /** Called after a bank transfer is recorded (it is still waiting for a second person). */
  onRecorded?: (result: BankTransferResult) => void;
  /** Overrides the role check; for previews and tests. */
  allowBankTransfer?: boolean;
  /** The guest's phone number, to prefill the MoMo number. */
  phone?: string | undefined;
}) {
  const qc = useQueryClient();
  const online = useOnline();
  const once = useSingleFlight();
  const [shakeRef, shake] = useShake<HTMLDivElement>();
  const bankAllowed = allowBankTransfer ?? canRecordBankTransfer();
  const todayIso = format(new Date(), "yyyy-MM-dd");

  const [step, setStep] = useState<Step>("amount");
  const [method, setMethod] = useState<Method>("momo");
  const [text, setText] = useState("");
  const [company, setCompany] = useState("");
  const [reference, setReference] = useState("");
  const [paidOn, setPaidOn] = useState(todayIso);
  const [momoPhone, setMomoPhone] = useState(guestPhone ?? "");
  const [network, setNetwork] = useState<Network | undefined>(guestPhone ? guessNetwork(guestPhone) : undefined);
  const [started, setStarted] = useState<PaystackStart>();
  const [touched, setTouched] = useState(false);
  const requestId = useRef(crypto.randomUUID());
  const [result, setResult] = useState<BankTransferResult>();

  const check = checkAmount(text, owed);
  const amount = check.ok ? check.value : 0;
  const isBank = method === "bank";
  const companyCheck = checkCompanyName(company);
  const refCheck = checkBankReference(reference);
  const dateCheck = checkPaidOn(paidOn, todayIso);
  const phoneOk = normalizeGhanaPhone(momoPhone) !== null;
  const isMomo = method === "momo";
  const allOk = check.ok && (!isBank || (companyCheck.ok && refCheck.ok && dateCheck.ok)) && (!isMomo || (phoneOk && !!network));

  const pay = useMutation({
    mutationFn: async () => {
      if (isBank) {
        return recordBankTransfer({
          reservationId,
          amount,
          bankReference: reference,
          paidOn,
          requestId: requestId.current,
          payerName: company,
        });
      }
      return startPaystackPayment({
        reservationId,
        amount,
        method: method as "momo" | "card",
        purpose: "bill",
        requestId: requestId.current,
        ...(isMomo ? { phone: momoPhone, ...(network ? { network } : {}) } : {}),
      });
    },
    retry: 0,
    onSuccess: (r) => {
      if ("reference" in r) {
        // MoMo prompt sent or card link made. The bill only changes when Paystack confirms; we just watch for it.
        setStarted(r);
        setStep("watch");
        return;
      }
      setResult(r);
      setStep("done");
      for (const key of [["reservation", reservationId], ["reservations"], ["guests"], ["operations"], ["payments"]]) {
        void qc.invalidateQueries({ queryKey: key });
      }
      onRecorded?.(r);
    },
    onError: (err) => {
      if (isPaystackNotConnected(err)) setStep("paystack");
      else shake();
    },
  });

  // A fresh request id every time the dialog opens: a double tap repeats one id, a new payment gets a new one
  const { reset } = pay;
  useEffect(() => {
    if (open) {
      requestId.current = crypto.randomUUID();
      setStep("amount");
      setMethod("momo");
      setText("");
      setCompany("");
      setReference("");
      setPaidOn(format(new Date(), "yyyy-MM-dd"));
      setMomoPhone(guestPhone ?? "");
      setNetwork(guestPhone ? guessNetwork(guestPhone) : undefined);
      setStarted(undefined);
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
    if (!allOk) return shake();
    pay.reset();
    setStep("confirm");
  };

  const problem = pay.isError && !isPaystackNotConnected(pay.error) ? paymentError(pay.error) : undefined;
  const notOn = pay.isError && bankTransfersNotSwitchedOn(pay.error);
  const left = Math.round((owed - amount) * 100) / 100;
  const show = (ok: boolean) => touched && !ok;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[94dvh] gap-0 overflow-y-auto p-0 sm:max-w-[480px]">
        {step === "done" && result ? (
          <div className="content-reveal min-w-0 px-6 pt-8 pb-6 text-center" aria-live="polite">
            <DialogHeader className="items-center">
              <div className="mb-2 grid place-items-center">
                <SuccessCheck />
              </div>
              <DialogTitle className="font-display text-[24px] font-bold">Transfer recorded</DialogTitle>
              <DialogDescription>
                {formatCedis(result.amount)} bank transfer from {company.trim() || guest}. It is waiting for a second person to confirm.
              </DialogDescription>
            </DialogHeader>
            {result.receiptNo && (
              <p className="font-display num mt-5 rounded-xl bg-hover px-4 py-3 text-[26px] font-extrabold tracking-[0.02em]">{result.receiptNo}</p>
            )}
            <p className="mt-4 text-[15px] text-muted-foreground">
              The bill does not go down until someone else opens this payment under Payments and confirms the money is in the bank.
              Then the receipt is made and emailed to the guest by itself.
            </p>
            <Button size="lg" className="mt-6 w-full" onClick={onClose}>
              Done
            </Button>
          </div>
        ) : step === "watch" && started ? (
          <div className="min-w-0 px-6 pt-8 pb-6">
            <DialogHeader className="items-center text-center">
              <DialogTitle className="font-display text-[22px] font-bold">
                {started.link ? "Payment link" : "Waiting for MoMo"}
              </DialogTitle>
              <DialogDescription>
                {formatCedis(started.amount)} from {guest}
                {room ? `, ${roomWords(room)}` : ""}
              </DialogDescription>
            </DialogHeader>
            <div className="mt-5">
              <PaystackPayment
                start={started}
                guest={guest}
                phone={momoPhone}
                networkLabel={network ? networkLabel(network) : undefined}
                onGiveUp={onClose}
                onTryAgain={() => {
                  requestId.current = crypto.randomUUID();
                  pay.reset();
                  setStarted(undefined);
                  setStep("amount");
                }}
              />
            </div>
          </div>
        ) : step === "paystack" ? (
          <div className="content-reveal min-w-0 px-6 pt-8 pb-6 text-center" aria-live="polite">
            <DialogHeader className="items-center">
              <div className="mb-2 grid size-16 place-items-center rounded-full bg-hover text-muted-foreground">
                {method === "card" ? <CreditCard className="size-8" strokeWidth={1.7} aria-hidden /> : <Smartphone className="size-8" strokeWidth={1.7} aria-hidden />}
              </div>
              <DialogTitle className="font-display text-[22px] font-bold">Paystack is not switched on yet</DialogTitle>
              <DialogDescription className="max-w-[36ch] text-[15px] leading-relaxed">
                The owner needs to finish setting it up. Then the guest gets a MoMo prompt on their phone (or a card payment link) and the bill updates by itself.
              </DialogDescription>
            </DialogHeader>
            <p className="mt-4 text-[14.5px] font-semibold text-muted-foreground">Nothing was recorded. The bill has not changed.</p>
            <div className="mt-6 grid grid-cols-[1fr_1.6fr] gap-2.5">
              <Button type="button" size="lg" variant="outline" onClick={() => setStep("amount")}>
                <ArrowLeft aria-hidden /> Change
              </Button>
              <Button type="button" size="lg" onClick={onClose}>
                Close
              </Button>
            </div>
          </div>
        ) : (
          <>
            <DialogHeader className="px-6 pt-6">
              <DialogTitle className="font-display text-[22px] font-bold">
                {step === "amount" ? "Take payment" : "Check before you save"}
              </DialogTitle>
              <DialogDescription>
                {step === "amount"
                  ? isBank
                    ? "Record a company's bank transfer from the bank statement."
                    : "The guest pays on their own phone or card."
                  : isBank
                    ? "Check it against the bank statement. Save only if it matches."
                    : "Check the amount and method before it goes to the guest."}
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
                    <div role="radiogroup" aria-labelledby="pay-method" className={cn("grid gap-2", bankAllowed ? "grid-cols-3" : "grid-cols-2")}>
                      <MethodTile icon={Smartphone} label="MoMo" selected={method === "momo"} onSelect={() => setMethod("momo")} />
                      <MethodTile icon={CreditCard} label="Card" selected={method === "card"} onSelect={() => setMethod("card")} />
                      {bankAllowed && <MethodTile icon={Landmark} label="Bank transfer" selected={isBank} onSelect={() => setMethod("bank")} />}
                    </div>
                    <p className="mt-2 text-[13.5px] text-muted-foreground">
                      {isBank ? "For companies. A second person confirms it before the bill goes down." : "A guest with only cash can pay by MoMo."}
                    </p>
                  </div>

                  <div>
                    <label htmlFor="pay-amount" className="mb-1.5 block text-[14px] font-bold">
                      How much?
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
                        aria-invalid={show(check.ok)}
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
                      role={show(check.ok) ? "alert" : undefined}
                      className={cn("mt-2 min-h-5 text-[14px]", show(check.ok) ? "font-semibold text-[var(--danger)]" : "text-muted-foreground")}
                    >
                      {!check.ok && touched ? check.message : "It can be less than the full amount."}
                    </p>
                  </div>

                  {isBank && (
                    <div className="content-reveal space-y-3.5">
                      <div>
                        <label htmlFor="pay-company" className="mb-1.5 block text-[14px] font-bold">Company that paid</label>
                        <input
                          id="pay-company"
                          autoComplete="off"
                          value={company}
                          onChange={(e) => setCompany(e.target.value)}
                          placeholder="For example Acme Ltd"
                          aria-invalid={show(companyCheck.ok)}
                          aria-describedby={show(companyCheck.ok) ? "pay-company-err" : undefined}
                          className={FIELD}
                        />
                        {!companyCheck.ok && touched && (
                          <p id="pay-company-err" role="alert" className="mt-1.5 text-[14px] font-semibold text-[var(--danger)]">{companyCheck.message}</p>
                        )}
                      </div>
                      <div>
                        <label htmlFor="pay-ref" className="mb-1.5 block text-[14px] font-bold">Bank reference</label>
                        <input
                          id="pay-ref"
                          autoComplete="off"
                          value={reference}
                          onChange={(e) => setReference(e.target.value)}
                          placeholder="From the bank statement"
                          aria-invalid={show(refCheck.ok)}
                          aria-describedby={show(refCheck.ok) ? "pay-ref-err" : undefined}
                          className={cn(FIELD, "num")}
                        />
                        {!refCheck.ok && touched && (
                          <p id="pay-ref-err" role="alert" className="mt-1.5 text-[14px] font-semibold text-[var(--danger)]">{refCheck.message}</p>
                        )}
                      </div>
                      <div>
                        <label htmlFor="pay-date" className="mb-1.5 block text-[14px] font-bold">Date paid</label>
                        <input
                          id="pay-date"
                          type="date"
                          max={todayIso}
                          value={paidOn}
                          onChange={(e) => setPaidOn(e.target.value)}
                          aria-invalid={show(dateCheck.ok)}
                          aria-describedby={show(dateCheck.ok) ? "pay-date-err" : undefined}
                          className={cn(FIELD, "num")}
                        />
                        {!dateCheck.ok && touched && (
                          <p id="pay-date-err" role="alert" className="mt-1.5 text-[14px] font-semibold text-[var(--danger)]">{dateCheck.message}</p>
                        )}
                      </div>
                    </div>
                  )}

                  {isMomo && (
                    <div className="content-reveal space-y-3.5">
                      <div>
                        <label htmlFor="pay-phone" className="mb-1.5 block text-[14px] font-bold">Guest's MoMo number</label>
                        <input
                          id="pay-phone"
                          type="tel"
                          inputMode="tel"
                          autoComplete="off"
                          value={momoPhone}
                          onChange={(e) => {
                            setMomoPhone(e.target.value);
                            const g = guessNetwork(e.target.value);
                            if (g) setNetwork(g);
                          }}
                          placeholder="024 123 4567"
                          aria-invalid={show(phoneOk)}
                          aria-describedby={show(phoneOk) ? "pay-phone-err" : undefined}
                          className={cn(FIELD, "num")}
                        />
                        {!phoneOk && touched && (
                          <p id="pay-phone-err" role="alert" className="mt-1.5 text-[14px] font-semibold text-[var(--danger)]">
                            Enter the 10 digits of the guest's number, for example 024 123 4567.
                          </p>
                        )}
                      </div>
                      <div>
                        <p id="pay-network" className="mb-2 text-[14px] font-bold">Which network?</p>
                        <div role="radiogroup" aria-labelledby="pay-network" className="grid grid-cols-3 gap-2">
                          {NETWORKS.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              role="radio"
                              aria-checked={network === n.id}
                              onClick={() => setNetwork(n.id)}
                              className={cn(
                                "min-h-12 rounded-xl border px-2 text-[14.5px] font-bold transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.97]",
                                network === n.id ? "border-[var(--verd)] bg-[#e3f4ec] text-[var(--verd)]" : "border-border bg-card hover:bg-hover",
                              )}
                            >
                              {n.label}
                            </button>
                          ))}
                        </div>
                        {!network && touched && (
                          <p role="alert" className="mt-1.5 text-[14px] font-semibold text-[var(--danger)]">Choose the guest's network.</p>
                        )}
                      </div>
                    </div>
                  )}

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
                  <span className="text-[14px] font-semibold text-muted-foreground">{isBank ? "You are recording" : "You are asking for"}</span>
                  <span className="font-display num mt-0.5 block text-[44px] leading-none font-extrabold tracking-[-0.02em]">{formatCedis(amount)}</span>
                  <p className="mt-3 text-[18px] leading-snug font-bold">
                    {isBank ? (
                      <>
                        bank transfer from {company.trim()} for {guest}
                        {room ? `, ${roomWords(room)}` : ""}, ref <span className="num">{reference.trim()}</span>
                      </>
                    ) : (
                      <>
                        {METHOD_WORDS[method]} from {guest}
                        {room ? `, ${roomWords(room)}` : ""}
                        {isMomo && network && (
                          <>
                            , {networkLabel(network)} <span className="num">{formatGhanaPhone(momoPhone)}</span>
                          </>
                        )}
                      </>
                    )}
                  </p>
                  {isBank && <p className="num mt-2 text-[14.5px] text-muted-foreground">Paid into the bank on {prettyDate(paidOn)}</p>}
                  <p className="num mt-2 text-[14.5px] text-muted-foreground">
                    {isBank
                      ? "Waiting for a second person to confirm. The bill does not go down until then."
                      : left <= 0
                        ? "This pays the bill in full."
                        : `Still to pay after this: ${formatCedis(left)}`}
                  </p>
                </div>

                {problem && (
                  <div className="mx-6 mt-3 grid gap-2.5">
                    <p role="alert" className="flex items-start gap-2 rounded-xl bg-[#fbe6e6] px-4 py-3 text-[14.5px] font-semibold text-[var(--danger)]">
                      <TriangleAlert className="mt-0.5 size-4.5 shrink-0" aria-hidden />
                      {problem}
                    </p>
                  </div>
                )}

                <div ref={shakeRef} className="grid grid-cols-[1fr_1.6fr] gap-2.5 px-6 pt-4 pb-6">
                  <Button type="button" size="lg" variant="outline" onClick={() => setStep("amount")} disabled={pay.isPending}>
                    <ArrowLeft aria-hidden /> Change
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    disabled={pay.isPending || !online || notOn || !allOk}
                    onClick={() => once((done) => pay.mutate(undefined, { onSettled: done }))}
                  >
                    <TextSwap>
                      {!online ? OFFLINE_REASON : pay.isPending ? "Working…" : isBank ? "Record transfer" : method === "momo" ? "Send to guest's phone" : "Get card link"}
                    </TextSwap>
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
