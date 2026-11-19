import { useCallback, useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useShake } from "@/components/motion/useShake";
import { friendlyError, isNetworkError } from "@/lib/errors";
import { getQuickLockStatus, getSignedInAt, setMyPin } from "@/lib/api/quick-lock";
import { IDLE_LOCK_MINUTES, pinProblem, wrongPinMessage, type QuickLockStatus } from "./quick-lock";
import { PinPad } from "./PinPad";
import { useFullSignOut } from "./use-full-sign-out";

/** Fired after a PIN is saved, so the lock picks it up at once. */
export const PIN_CHANGED_EVENT = "hms:pin-changed";

type Step = "current" | "new" | "confirm";
export type SetPinMode = "first" | "change" | "reset";

/** Changing a PIN needs the current one unless the person signed in fully in the last 10 minutes (the server checks). */
const FRESH_SIGN_IN_MS = 10 * 60_000;
export async function needsCurrentPin(hasPin: boolean): Promise<boolean> {
  if (!hasPin) return false;
  const at = await getSignedInAt();
  return !at || Date.now() - at.getTime() > FRESH_SIGN_IN_MS;
}

const TITLES: Record<Step, string> = {
  current: "Type your current PIN",
  new: "Choose a new PIN",
  confirm: "Type the new PIN again",
};

/** Choose a PIN (first time, after "forgot", or to change it). One question per step, on a big number pad. */
export function SetPinDialog({
  open,
  mode,
  askCurrent,
  onClose,
}: {
  open: boolean;
  mode: SetPinMode;
  askCurrent: boolean;
  onClose: (saved: boolean) => void;
}) {
  const fullSignOut = useFullSignOut();
  const [step, setStep] = useState<Step>(askCurrent ? "current" : "new");
  const [value, setValue] = useState("");
  const [current, setCurrent] = useState<string | undefined>(undefined);
  const [chosen, setChosen] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [dotsRef, shake] = useShake<HTMLDivElement>();

  useEffect(() => {
    if (!open) return;
    setStep(askCurrent ? "current" : "new");
    setValue("");
    setCurrent(undefined);
    setChosen("");
    setProblem("");
  }, [open, askCurrent]);

  const fail = (message: string, next: Step) => {
    setProblem(message);
    setValue("");
    setStep(next);
    shake();
  };

  const save = async (pin: string, currentPin: string | undefined) => {
    setBusy(true);
    try {
      const a = await setMyPin(pin, currentPin);
      if (a.ok) {
        window.dispatchEvent(new Event(PIN_CHANGED_EVENT));
        toast.success("PIN saved", { description: "Use it to open the screen when it locks." });
        onClose(true);
        return;
      }
      if (a.reason === "too_many") {
        onClose(false);
        await fullSignOut("pin");
        return;
      }
      if (a.reason === "wrong") fail(wrongPinMessage(a.triesLeft), "current");
      else fail("Type your current PIN first.", "current");
    } catch (e) {
      fail(isNetworkError(e) ? "No internet. Connect, then try again." : friendlyError(e), currentPin ? "current" : "new");
    } finally {
      setBusy(false);
    }
  };

  const submit = () => {
    if (busy) return;
    const typed = value;
    setProblem("");
    if (step === "current") {
      setCurrent(typed);
      setValue("");
      // Asked for the current PIN after the new one was chosen: save straight away
      if (chosen) void save(chosen, typed);
      else setStep("new");
      return;
    }
    if (step === "new") {
      const why = pinProblem(typed);
      if (why) return fail(why, "new");
      setChosen(typed);
      setValue("");
      setStep("confirm");
      return;
    }
    if (typed !== chosen) {
      setChosen("");
      return fail("The two PINs were not the same. Choose your PIN again.", "new");
    }
    setValue("");
    void save(chosen, current);
  };

  const description =
    step === "current"
      ? "To change it, first type the PIN you use now."
      : step === "confirm"
        ? "Type the same numbers once more."
        : mode === "first"
          ? `When nobody uses the screen for ${IDLE_LOCK_MINUTES} minutes it locks. Your PIN opens it again. Pick 4 to 6 numbers only you know.`
          : "Pick 4 to 6 numbers only you know. Not your birthday, not 1234.";

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose(false)}>
      <DialogContent className="gap-0 p-0 sm:max-w-[400px]" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader className="px-6 pt-6">
          <DialogTitle className="font-display text-[19px] font-bold">
            {mode === "first" && step === "new" ? "Choose a PIN for the lock screen" : TITLES[step]}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="px-6 pt-6">
          <PinPad
            value={value}
            onChange={(v) => {
              setValue(v);
              if (problem) setProblem("");
            }}
            onSubmit={submit}
            submitLabel={step === "confirm" ? "Save" : "Next"}
            busy={busy}
            dotsRef={dotsRef}
            label={TITLES[step]}
            keyboard={open}
          />
          <p role="alert" className="mt-4 min-h-[21px] text-center text-[14px] font-medium text-danger">
            {problem}
          </p>
        </div>
        <div className="flex flex-col gap-2 p-6 pt-3">
          {mode === "first" ? (
            <>
              <Button variant="ghost" size="lg" disabled={busy} onClick={() => onClose(false)}>
                Not now
              </Button>
              <p className="text-center text-[13px] text-muted-foreground">
                Without a PIN you are signed out after {IDLE_LOCK_MINUTES} minutes instead.
              </p>
            </>
          ) : (
            <Button variant="ghost" size="lg" disabled={busy} onClick={() => onClose(false)}>
              Cancel
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** My account: choose or change the lock-screen PIN. Hidden until the database part is switched on. */
export function PinCard() {
  const [status, setStatus] = useState<QuickLockStatus | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [askCurrent, setAskCurrent] = useState(true);

  const load = useCallback(() => {
    void getQuickLockStatus().then(setStatus);
  }, []);
  useEffect(() => {
    load();
    window.addEventListener(PIN_CHANGED_EVENT, load);
    return () => window.removeEventListener(PIN_CHANGED_EVENT, load);
  }, [load]);

  if (!status) return null;

  const start = async () => {
    setAskCurrent(await needsCurrentPin(status.hasPin));
    setOpen(true);
  };

  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-sm md:p-6">
      <h2 className="font-display text-[18px] font-bold">Lock screen PIN</h2>
      <p className="mt-1 text-[14px] text-muted-foreground">
        {status.hasPin
          ? `After ${IDLE_LOCK_MINUTES} minutes with no activity the screen locks. Your PIN opens it. Your password and phone code are needed once a day.`
          : `You have no PIN yet, so you are signed out after ${IDLE_LOCK_MINUTES} minutes with no activity. Choose a PIN to lock the screen instead.`}
      </p>
      <div className="mt-5">
        <Button variant={status.hasPin ? "outline" : "default"} size="lg" className="w-full sm:w-auto" onClick={start}>
          <KeyRound strokeWidth={1.75} /> {status.hasPin ? "Change my PIN" : "Choose a PIN"}
        </Button>
      </div>
      <SetPinDialog
        open={open}
        mode={status.hasPin ? "change" : "first"}
        askCurrent={askCurrent}
        onClose={() => setOpen(false)}
      />
    </section>
  );
}
