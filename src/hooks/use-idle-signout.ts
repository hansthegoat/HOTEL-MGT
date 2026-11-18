import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { signOut } from "@/lib/auth";

/**
 * OWNER DECISION: minutes with no touching of the screen before the app asks "Still there?".
 * One minute later the person is signed out. Shorter is safer on the shared front-desk PC/tablet;
 * longer is kinder to someone with a guest on the phone. Change it here, nowhere else.
 */
export const IDLE_SIGN_OUT_MINUTES = 15; // owner, 2026-11-18
/** How long the "Still there?" warning stays up before sign-out. */
export const IDLE_WARNING_SECONDS = 60;

export interface IdleTimerOptions {
  idleMs: number;
  warnMs: number;
  onWarn: (secondsLeft: number) => void;
  onTick: (secondsLeft: number) => void;
  onResume: () => void;
  onExpire: () => void;
}

/**
 * The idle clock, free of React so it can be tested with fake timers.
 * active --(idleMs, no activity)--> warning --(warnMs)--> expired. "stay" or a signal from another tab goes back to active.
 * Deadlines are real timestamps, so a tab that was asleep still expires on time when it wakes.
 */
export function createIdleTimer(o: IdleTimerOptions) {
  let phase: "active" | "warning" | "expired" = "active";
  let idleDeadline = Date.now() + o.idleMs;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let tick: ReturnType<typeof setInterval> | undefined;

  const clear = () => {
    clearTimeout(idleTimer);
    clearInterval(tick);
  };
  const secondsLeft = () => Math.max(0, Math.ceil((idleDeadline + o.warnMs - Date.now()) / 1000));

  const expire = () => {
    if (phase === "expired") return;
    phase = "expired";
    clear();
    o.onExpire();
  };
  const warn = () => {
    if (phase !== "active") return;
    phase = "warning";
    clearTimeout(idleTimer);
    o.onWarn(secondsLeft());
    tick = setInterval(() => (Date.now() >= idleDeadline + o.warnMs ? expire() : o.onTick(secondsLeft())), 1000);
  };
  const start = () => {
    clear();
    phase = "active";
    idleDeadline = Date.now() + o.idleMs;
    idleTimer = setTimeout(warn, o.idleMs);
  };
  start();

  return {
    phase: () => phase,
    /** Pointer, key or touch: restarts the clock while active. Returns true if it counted. */
    activity() {
      if (phase !== "active") return false;
      start();
      return true;
    },
    /** "I'm still here", or another tab says it is in use: restarts from any state but expired. */
    stay() {
      if (phase === "expired") return;
      const wasWarning = phase === "warning";
      start();
      if (wasWarning) o.onResume();
    },
    /** Call when the tab wakes up: catches deadlines missed while timers were paused. */
    check() {
      if (phase === "expired") return;
      const now = Date.now();
      if (now >= idleDeadline + o.warnMs) expire();
      else if (now >= idleDeadline) warn();
    },
    stop() {
      phase = "expired";
      clear();
    },
  };
}

const CHANNEL = "hms-activity";
const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "touchstart", "wheel"] as const;

/** Signs out after IDLE_SIGN_OUT_MINUTES of no activity, with a warning first. Mount once, in the signed-in shell. */
export function useIdleSignOut() {
  const navigate = useNavigate();
  const [warning, setWarning] = useState<{ secondsLeft: number } | null>(null);
  const stayRef = useRef<() => void>(() => {});

  useEffect(() => {
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL) : null;
    let lastSeen = 0;
    let lastSent = 0;

    const timer = createIdleTimer({
      idleMs: IDLE_SIGN_OUT_MINUTES * 60_000,
      warnMs: IDLE_WARNING_SECONDS * 1000,
      onWarn: (secondsLeft) => setWarning({ secondsLeft }),
      onTick: (secondsLeft) => setWarning({ secondsLeft }),
      onResume: () => setWarning(null),
      onExpire: () => {
        setWarning(null);
        const { pathname, search, hash } = window.location;
        const back = `${pathname}${search}${hash}`;
        void signOut().finally(() =>
          navigate({
            to: "/login",
            search: { reason: "idle", ...(pathname === "/" ? {} : { redirect: back }) },
            replace: true,
          }),
        );
      },
    });

    const onActivity = () => {
      const now = Date.now();
      if (now - lastSeen < 1000) return; // pointer-move fires constantly; once a second is plenty
      lastSeen = now;
      if (!timer.activity()) return;
      if (now - lastSent > 5000) {
        lastSent = now;
        channel?.postMessage("active"); // keeps this person's other tabs from timing out
      }
    };
    const onVisible = () => document.visibilityState === "visible" && timer.check();

    stayRef.current = () => {
      timer.stay();
      channel?.postMessage("active");
    };
    channel?.addEventListener("message", () => timer.stay());
    for (const ev of ACTIVITY_EVENTS) window.addEventListener(ev, onActivity, { passive: true });
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      timer.stop();
      for (const ev of ACTIVITY_EVENTS) window.removeEventListener(ev, onActivity);
      document.removeEventListener("visibilitychange", onVisible);
      channel?.close();
    };
  }, [navigate]);

  const stay = useCallback(() => stayRef.current(), []);
  return { warning, stay };
}
