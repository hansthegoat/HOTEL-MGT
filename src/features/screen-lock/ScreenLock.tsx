import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import { BrandMark } from "@/components/shared/Wordmark";
import { useShake } from "@/components/motion/useShake";
import { recordScreenLock, verifyMyPin } from "@/lib/api/screen-lock";
import { signOut, type Staff } from "@/lib/auth";
import { readLocked, readPinLength, triesLeftMessage, useIdleLock, writeLocked } from "@/lib/screen-lock";
import { PinPad } from "./PinPad";

/**
 * Wraps the app. While locked, the app stays mounted (so a half-filled form survives) but is
 * inert, hidden from screen readers and fully covered by a solid lock screen.
 * Client-side scaffolding: the PIN itself is checked on the server.
 */
export function ScreenLockGate({ staff, enabled, children }: { staff: Staff; enabled: boolean; children: ReactNode }) {
  const [locked, setLocked] = useState(() => enabled && readLocked(staff.id));

  const lock = useCallback(() => {
    writeLocked(staff.id, true);
    setLocked(true);
    toast.dismiss();
    // Close any open dialog or menu: they live outside the app wrapper
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    void recordScreenLock();
  }, [staff.id]);

  const unlock = useCallback(() => {
    writeLocked(staff.id, false);
    setLocked(false);
  }, [staff.id]);

  useIdleLock(lock, enabled && !locked);

  // A flag left over from before the feature was switched off must not trap anyone
  useEffect(() => {
    if (!enabled) writeLocked(staff.id, false);
  }, [enabled, staff.id]);

  const isLocked = enabled && locked;
  return (
    <>
      <div inert={isLocked} aria-hidden={isLocked || undefined} style={isLocked ? { visibility: "hidden" } : undefined}>
        {children}
      </div>
      {isLocked && createPortal(<LockScreen staff={staff} onUnlock={unlock} />, document.body)}
    </>
  );
}

function LockScreen({ staff, onUnlock }: { staff: Staff; onUnlock: () => void }) {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [dotsRef, shake] = useShake<HTMLDivElement>();
  const rootRef = useRef<HTMLDivElement>(null);
  const length = readPinLength(staff.id);

  useEffect(() => {
    rootRef.current?.focus();
  }, []);

  const leave = useCallback(async () => {
    writeLocked(staff.id, false);
    await signOut();
    navigate({ to: "/login", replace: true });
  }, [navigate, staff.id]);

  const submit = async (value: string) => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await verifyMyPin(value);
      if (result.ok) {
        onUnlock();
        return;
      }
      if (result.signedOut) {
        toast.error("Too many wrong tries. You were signed out.");
        await leave();
        return;
      }
      setMessage(triesLeftMessage(result.triesLeft));
      shake();
      setPin("");
    } catch {
      setMessage("Could not check. Try again.");
      shake();
      setPin("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div
      ref={rootRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Screen locked"
      initial={{ opacity: reduce ? 1 : 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduce ? 0 : 0.2, ease: [0.23, 1, 0.32, 1] }}
      // Dialogs underneath set body pointer-events to none; the lock must stay tappable
      style={{ pointerEvents: "auto" }}
      className="fixed inset-0 z-[2147483000] flex flex-col items-center justify-center gap-8 overflow-y-auto bg-background px-6 py-8 outline-none"
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <BrandMark className="size-16" />
        <h1 className="font-serif text-[28px] tracking-[-0.02em]">Locked: {staff.firstName}</h1>
        <p className="text-[14px] text-muted-foreground">Type your PIN to open.</p>
      </div>

      <PinPad
        value={pin}
        onChange={setPin}
        onSubmit={submit}
        length={length}
        disabled={busy}
        dotsRef={dotsRef}
        status={message ? { text: message, tone: "error" } : null}
      />

      <button
        type="button"
        onClick={leave}
        className="flex min-h-12 items-center px-4 text-[14px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
      >
        Not you? Sign out
      </button>
    </motion.div>
  );
}
