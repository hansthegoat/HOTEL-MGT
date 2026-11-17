import { useEffect, useRef } from "react";

/** Minutes of no pointer, keyboard or touch activity before the screen locks. */
export const IDLE_MINUTES = 5;
export const IDLE_MS = IDLE_MINUTES * 60_000;

export const PIN_MIN = 4;
export const PIN_MAX = 6;

const LOCK_KEY = "hms_locked";
const PIN_LEN_KEY = "hms_pin_len";

// -- PIN entry logic (pure) ---------------------------------------------------------------------
export type PinKey = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "back";

/** Applies one key to the PIN being typed. Extra digits past `max` are ignored. */
export function applyPinKey(pin: string, key: PinKey, max = PIN_MAX): string {
  if (key === "back") return pin.slice(0, -1);
  return pin.length >= max ? pin : pin + key;
}

/** Maps a keyboard event key to a PIN key; null for everything else. */
export function pinKeyFromEvent(key: string): PinKey | "enter" | null {
  if (/^[0-9]$/.test(key)) return key as PinKey;
  if (key === "Backspace") return "back";
  if (key === "Enter") return "enter";
  return null;
}

/** Submit by itself when the PIN reaches its length (the known length, else the maximum). */
export function shouldAutoSubmit(pin: string, knownLength?: number | null): boolean {
  return pin.length === (knownLength ?? PIN_MAX);
}

export function canSubmitPin(pin: string): boolean {
  return pin.length >= PIN_MIN && pin.length <= PIN_MAX;
}

export function triesLeftMessage(triesLeft: number): string {
  return `Wrong PIN. ${triesLeft} ${triesLeft === 1 ? "try" : "tries"} left.`;
}

// -- Storage (always guarded: private windows and blocked storage throw) ------------------------
/** The lock flag holds the staff id, so a reload stays locked but a different person never inherits it. */
export function readLocked(staffId: string): boolean {
  try {
    return window.sessionStorage.getItem(LOCK_KEY) === staffId;
  } catch {
    return false;
  }
}

export function writeLocked(staffId: string, locked: boolean) {
  try {
    if (locked) window.sessionStorage.setItem(LOCK_KEY, staffId);
    else window.sessionStorage.removeItem(LOCK_KEY);
  } catch {
    // Storage blocked: the lock still works until a reload
  }
}

/** The length of this person's PIN, so the keypad can submit on its own. Only a hint, never the PIN. */
export function readPinLength(staffId: string): number | null {
  try {
    const n = Number(window.localStorage.getItem(`${PIN_LEN_KEY}:${staffId}`));
    return Number.isInteger(n) && n >= PIN_MIN && n <= PIN_MAX ? n : null;
  } catch {
    return null;
  }
}

export function writePinLength(staffId: string, length: number) {
  try {
    window.localStorage.setItem(`${PIN_LEN_KEY}:${staffId}`, String(length));
  } catch {
    // Hint only
  }
}

// -- Idle timer ---------------------------------------------------------------------------------
const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "touchstart", "wheel"] as const;

/**
 * Calls `onIdle` after `idleMs` with no pointer, keyboard or touch activity, and also when the tab
 * comes back after being hidden for at least `idleMs`. Activity only stamps the time (cheap on
 * pointermove); one timeout re-arms itself for whatever idle time is left.
 */
export function useIdleLock(onIdle: () => void, enabled: boolean, idleMs = IDLE_MS) {
  const cb = useRef(onIdle);
  cb.current = onIdle;

  useEffect(() => {
    if (!enabled) return;
    let last = Date.now();
    let hiddenAt: number | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let fired = false;

    const fire = () => {
      if (fired) return;
      fired = true;
      cb.current();
    };
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(check, Math.max(0, idleMs - (Date.now() - last)));
    };
    function check() {
      if (Date.now() - last >= idleMs) fire();
      else arm();
    }
    const onActivity = () => {
      last = Date.now();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
      } else {
        if (hiddenAt !== null && Date.now() - hiddenAt >= idleMs) fire();
        hiddenAt = null;
        last = Date.now();
        arm();
      }
    };

    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, onActivity, { passive: true, capture: true }));
    document.addEventListener("visibilitychange", onVisibility);
    arm();
    return () => {
      clearTimeout(timer);
      ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, onActivity, { capture: true }));
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, idleMs]);
}
