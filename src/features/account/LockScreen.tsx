import { useEffect, useRef, useState } from "react";
import { Lock, LogOut } from "lucide-react";
import { BrandMark } from "@/components/shared/Wordmark";
import { Button } from "@/components/ui/button";
import { useShake } from "@/components/motion/useShake";
import { friendlyError, isNetworkError } from "@/lib/errors";
import { unlockWithPin } from "@/lib/api/quick-lock";
import { nextLockStep, type SignedOutReason } from "./quick-lock";
import { PinPad } from "./PinPad";

/**
 * The full-screen lock. The page behind it is NOT rendered (QuickLock unmounts it), so nothing can be read through it.
 * The PIN is checked on the server; wrong tries are counted there. Five wrong tries sign the person out completely.
 */
export function LockScreen({
  name,
  onUnlocked,
  onSignOut,
}: {
  name: string;
  onUnlocked: () => void;
  onSignOut: (reason: SignedOutReason | null, opts?: { forgot?: boolean }) => void;
}) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [dotsRef, shake] = useShake<HTMLDivElement>();
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Screen readers land on the lock, not on whatever had focus before
  useEffect(() => headingRef.current?.focus(), []);

  const submit = async () => {
    if (busy) return;
    const typed = pin;
    setBusy(true);
    setProblem("");
    try {
      const step = nextLockStep(await unlockWithPin(typed));
      if (step.kind === "open") {
        onUnlocked();
        return;
      }
      if (step.kind === "sign_out") {
        onSignOut(step.why);
        return;
      }
      setPin("");
      setProblem(step.message);
      shake();
    } catch (e) {
      // Nothing was counted: the server never answered
      setProblem(isNetworkError(e) ? "No internet. Connect, then try again." : friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lock-title"
      className="surface-brand fixed inset-0 z-[100] overflow-y-auto"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="mx-auto flex min-h-full w-full max-w-[400px] flex-col items-center px-4 py-8">
        <div className="flex flex-col items-center text-center">
          <BrandMark tone="cream" className="size-14" />
          <p className="mt-5 inline-flex items-center gap-1.5 text-[14px] font-medium text-muted-foreground">
            <Lock aria-hidden className="size-4" strokeWidth={2} /> Screen locked
          </p>
          <h1
            id="lock-title"
            ref={headingRef}
            tabIndex={-1}
            className="mt-1 max-w-full break-words font-display text-[26px] font-bold leading-tight tracking-[-0.02em] outline-none"
          >
            {name}
          </h1>
          <p className="mt-2 text-[15px] text-muted-foreground">Type your PIN to carry on.</p>
        </div>

        <div className="mt-8 w-full">
          <PinPad
            value={pin}
            onChange={(v) => {
              setPin(v);
              if (problem) setProblem("");
            }}
            onSubmit={submit}
            submitLabel={busy ? "Checking" : "Open"}
            busy={busy}
            tone="dark"
            dotsRef={dotsRef}
            label="Your PIN"
          />
          <p role="alert" className="mt-4 min-h-[44px] text-center text-[15px] font-semibold text-[#ffb4b4]">
            {problem}
          </p>
        </div>

        <div className="mt-auto flex w-full flex-col items-center gap-1 pt-6">
          <Button
            variant="ghost"
            size="lg"
            className="w-full text-white hover:bg-white/10 hover:text-white"
            disabled={busy}
            onClick={() => onSignOut(null)}
          >
            <LogOut strokeWidth={1.75} /> Not you? Sign out
          </Button>
          <Button
            variant="ghost"
            size="lg"
            className="w-full text-muted-foreground hover:bg-white/10 hover:text-white"
            disabled={busy}
            onClick={() => onSignOut("forgot", { forgot: true })}
          >
            Forgot your PIN?
          </Button>
        </div>
      </div>
    </div>
  );
}
