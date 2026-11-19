import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Staff } from "@/lib/auth";
import { getQuickLockStatus, getSignedInAt } from "@/lib/api/quick-lock";
import { IdleGuard } from "./IdleGuard";
import { LockScreen } from "./LockScreen";
import { PIN_CHANGED_EVENT, SetPinDialog, needsCurrentPin, type SetPinMode } from "./SetPin";
import {
  IDLE_LOCK_MS,
  fullSignInDue,
  idleMode,
  lastActiveKey,
  readLastActive,
  shouldLock,
  writeLastActive,
  type IdleMode,
  type SignedOutReason,
} from "./quick-lock";
import { clearPinReset, hasPinReset, markPinReset, useFullSignOut } from "./use-full-sign-out";

const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "touchstart", "wheel"] as const;
const CHECK_EVERY_MS = 5_000;
const SAVE_EVERY_MS = 5_000;
const PIN_PROMPT_KEY = "hms_pin_prompted";

/**
 * Guards the signed-in app while nobody is using it.
 *
 *  - Database script applied and the person has a PIN: after IDLE_LOCK_MINUTES the screen LOCKS. The app behind it
 *    is unmounted (not hidden), so nothing can be read. A PIN checked on the server opens it again.
 *  - Script not applied yet, no PIN chosen, or the database can't be asked: the old full sign-out (IdleGuard).
 *  - Once a day (see fullSignInDue) the person must sign in fully again: checked on open, on return to the app,
 *    when the screen would lock, and by the server on every unlock. Never in the middle of someone's work.
 */
export function QuickLock({ staff, children }: { staff: Staff; children: ReactNode }) {
  const fullSignOut = useFullSignOut();
  const [mode, setMode] = useState<IdleMode | "loading">("loading");
  const [locked, setLocked] = useState<boolean>(() => shouldLock(readLastActive(staff.id), null, Date.now()));
  const [pinPrompt, setPinPrompt] = useState<{ mode: SetPinMode; askCurrent: boolean } | null>(null);
  const signedInAt = useRef<Date | null>(null);
  const lastActivity = useRef<number>(Date.now());
  const leaving = useRef(false);

  const signOutFor = useCallback(
    (reason: SignedOutReason | null, opts?: { forgot?: boolean }) => {
      if (leaving.current) return;
      leaving.current = true;
      if (opts?.forgot) markPinReset(staff.id);
      void fullSignOut(reason);
    },
    [fullSignOut, staff.id],
  );

  /** True (and signs out) when the once-a-day full sign-in is due. An unreadable sign-in time is left to the server. */
  const dailyDue = useCallback(() => {
    const at = signedInAt.current;
    if (at && fullSignInDue(at, new Date())) {
      signOutFor("daily");
      return true;
    }
    return false;
  }, [signOutFor]);

  // 1. On open: when did this session sign in, has the screen been idle, what does the database say
  const refresh = useCallback(async () => {
    const [at, status] = await Promise.all([getSignedInAt(), getQuickLockStatus()]);
    signedInAt.current = at;
    if (dailyDue()) return;
    const next = idleMode(status);
    if (next === "full_sign_in") {
      signOutFor(status?.blocked ? "pin" : "daily");
      return;
    }
    setMode(next);
    if (next !== "lock") {
      setLocked(false); // the old sign-out takes over; it never locked
    } else {
      setLocked((was) => was && shouldLock(readLastActive(staff.id), at, Date.now()));
    }
    // Prompt for a PIN once per visit: first time, or after "Forgot your PIN?"
    if (status && !status.hasPin) {
      let prompted = false;
      try {
        prompted = window.sessionStorage.getItem(`${PIN_PROMPT_KEY}:${staff.id}`) === "1";
      } catch {
        prompted = false;
      }
      if (!prompted) setPinPrompt({ mode: "first", askCurrent: false });
    } else if (status?.hasPin && hasPinReset(staff.id)) {
      setPinPrompt({ mode: "reset", askCurrent: await needsCurrentPin(true) });
    }
  }, [dailyDue, signOutFor, staff.id]);

  useEffect(() => {
    void refresh();
    const onPinChanged = () => void refresh();
    window.addEventListener(PIN_CHANGED_EVENT, onPinChanged);
    return () => window.removeEventListener(PIN_CHANGED_EVENT, onPinChanged);
  }, [refresh]);

  // 2. Watch for activity and lock when idle (PIN mode only)
  useEffect(() => {
    if (mode !== "lock") return;
    let lastSeen = 0;
    let lastSaved = 0;

    const save = (at: number) => {
      lastSaved = Date.now();
      writeLastActive(staff.id, at);
    };
    const onActivity = () => {
      if (locked) return;
      const now = Date.now();
      if (now - lastSeen < 1000) return; // pointer-move fires constantly; once a second is plenty
      lastSeen = now;
      lastActivity.current = now;
      if (now - lastSaved > SAVE_EVERY_MS) save(now);
    };
    const check = () => {
      if (locked || leaving.current) return;
      // Another tab of this app counts as activity too: it saves to the same place
      const stored = readLastActive(staff.id);
      const last = Math.max(lastActivity.current, stored ?? 0);
      if (!shouldLock(last, signedInAt.current, Date.now(), IDLE_LOCK_MS)) return;
      if (dailyDue()) return;
      setLocked(true);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") save(lastActivity.current);
      else check();
    };
    // Unlocked in another tab: open here too
    const onStorage = (e: StorageEvent) => {
      if (!locked || e.key !== lastActiveKey(staff.id) || !e.newValue) return;
      const at = Number(e.newValue);
      if (Number.isFinite(at) && Date.now() - at < IDLE_LOCK_MS) {
        lastActivity.current = at;
        setLocked(false);
      }
    };

    // Unlocked here: this moment is activity
    if (!locked) {
      lastActivity.current = Math.max(lastActivity.current, readLastActive(staff.id) ?? 0, signedInAt.current?.getTime() ?? 0);
    }
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    for (const ev of ACTIVITY_EVENTS) window.addEventListener(ev, onActivity, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onVisibility);
    window.addEventListener("storage", onStorage);
    return () => {
      window.clearInterval(timer);
      for (const ev of ACTIVITY_EVENTS) window.removeEventListener(ev, onActivity);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onVisibility);
      window.removeEventListener("storage", onStorage);
    };
  }, [mode, locked, staff.id, dailyDue]);

  const unlocked = useCallback(() => {
    const now = Date.now();
    lastActivity.current = now;
    writeLastActive(staff.id, now);
    setLocked(false);
  }, [staff.id]);

  const closePinPrompt = (saved: boolean) => {
    const wasMode = pinPrompt?.mode;
    setPinPrompt(null);
    if (wasMode === "first") {
      try {
        window.sessionStorage.setItem(`${PIN_PROMPT_KEY}:${staff.id}`, "1");
      } catch {
        // Storage blocked: the prompt may come back on the next page load; harmless
      }
    }
    if (saved || wasMode === "reset") clearPinReset(staff.id);
  };

  // While the database is asked, a screen that should be locked shows only the navy ground: nothing to read
  if (locked && mode === "loading") {
    return <div aria-hidden className="surface-brand fixed inset-0 z-[100]" />;
  }
  if (locked && mode === "lock") {
    return <LockScreen name={staff.name} onUnlocked={unlocked} onSignOut={signOutFor} />;
  }

  return (
    <>
      {children}
      {mode === "sign_out" && <IdleGuard />}
      {pinPrompt && (
        <SetPinDialog open mode={pinPrompt.mode} askCurrent={pinPrompt.askCurrent} onClose={closePinPrompt} />
      )}
    </>
  );
}
