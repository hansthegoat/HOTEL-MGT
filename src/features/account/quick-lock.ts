/**
 * Quick lock: the rules, free of React and Supabase so they can be tested.
 *
 * OWNER DECISION (2026-11-19): after IDLE_LOCK_MINUTES with nobody touching the screen the app LOCKS (screen hidden,
 * a short PIN opens it) instead of signing out. The full sign-in (password, plus the phone code for owner, manager
 * and finance) is needed once a day per device. The database runs the same once-a-day rule
 * (docs/database/phase4_quick_lock.sql, full_sign_in_due) and refuses the PIN when it is due.
 */
import { IDLE_SIGN_OUT_MINUTES } from "@/hooks/use-idle-signout";

/** Minutes with no activity before the screen locks. Same number the old sign-out used. */
export const IDLE_LOCK_MINUTES = IDLE_SIGN_OUT_MINUTES;
export const IDLE_LOCK_MS = IDLE_LOCK_MINUTES * 60_000;
/** Wrong PINs in a row before the person is signed out completely. The database counts them, not the browser. */
export const PIN_TRIES = 5;
/** A full sign-in lasts at most this long... */
export const FULL_SIGN_IN_MAX_HOURS = 16;
/** ...and never past the start of the business day: 03:00 Ghana time, when the night audit runs. Ghana is UTC+0. */
export const BUSINESS_DAY_STARTS_HOUR = 3;

// ── Once a day ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** The most recent business-day start (03:00 Ghana = 03:00 UTC) at or before `now`. */
export function businessDayStart(now: Date): Date {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), BUSINESS_DAY_STARTS_HOUR));
  if (d.getTime() > now.getTime()) d.setUTCDate(d.getUTCDate() - 1);
  return d;
}

/**
 * THE ONCE-A-DAY RULE. A full sign-in (password + code) is needed again when the last one was more than
 * 16 hours ago, or before today's 03:00 (Ghana). Unknown sign-in time: needed.
 */
export function fullSignInDue(signedInAt: Date | null, now: Date): boolean {
  if (!signedInAt || Number.isNaN(signedInAt.getTime())) return true;
  if (now.getTime() - signedInAt.getTime() > FULL_SIGN_IN_MAX_HOURS * 3_600_000) return true;
  return signedInAt.getTime() < businessDayStart(now).getTime();
}

/** Ways of proving who you are that count as a sign-in (not a token refresh). Same list as the database. */
const SIGN_IN_METHODS = new Set([
  "password",
  "totp",
  "otp",
  "magiclink",
  "recovery",
  "invite",
  "email/signup",
  "sso/saml",
  "oauth",
  "mfa/phone",
  "mfa/webauthn",
]);

/** When this session last proved who the person is, from Supabase's list of sign-in methods (seconds since 1970). */
export function signedInAtFromMethods(methods: readonly unknown[] | null | undefined): Date | null {
  let latest = 0;
  for (const m of methods ?? []) {
    if (!m || typeof m !== "object") continue;
    const { method, timestamp } = m as { method?: unknown; timestamp?: unknown };
    if (typeof method !== "string" || !SIGN_IN_METHODS.has(method)) continue;
    if (typeof timestamp === "number" && Number.isFinite(timestamp) && timestamp > latest) latest = timestamp;
  }
  return latest > 0 ? new Date(latest * 1000) : null;
}

// ── Idle timing ──────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Should the screen be locked now? Activity is the later of the last touch saved on this device and the sign-in
 * itself (so a fresh sign-in never opens straight onto the lock). If neither is known, lock.
 */
export function shouldLock(lastActive: number | null, signedInAt: Date | null, now: number, idleMs = IDLE_LOCK_MS): boolean {
  const since = Math.max(lastActive ?? 0, signedInAt?.getTime() ?? 0);
  if (since <= 0) return true;
  return now - since >= idleMs;
}

const ACTIVE_KEY = "hms_last_active";

/** Last activity saved on this device for this person, or null when unknown or storage is blocked. */
export function readLastActive(userId: string, storage: Pick<Storage, "getItem"> | null = safeLocalStorage()): number | null {
  try {
    const raw = storage?.getItem(`${ACTIVE_KEY}:${userId}`);
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export function writeLastActive(userId: string, at: number, storage: Pick<Storage, "setItem"> | null = safeLocalStorage()) {
  try {
    storage?.setItem(`${ACTIVE_KEY}:${userId}`, String(at));
  } catch {
    // Storage blocked (private mode): the lock simply happens sooner on reopen
  }
}

export const lastActiveKey = (userId: string) => `${ACTIVE_KEY}:${userId}`;

function safeLocalStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

// ── PIN rules ────────────────────────────────────────────────────────────────────────────────────────────────────────

export const PIN_MIN = 4;
export const PIN_MAX = 6;

/** Why a new PIN can't be used, in plain words, or null when it is fine. Same rule as the database. */
export function pinProblem(pin: string): string | null {
  if (!/^[0-9]*$/.test(pin)) return "Use numbers only.";
  if (pin.length < PIN_MIN || pin.length > PIN_MAX) return `A PIN is ${PIN_MIN} to ${PIN_MAX} numbers.`;
  if (/^(.)\1*$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) {
    return "Too easy to guess. Don't use the same number, or numbers in a row.";
  }
  return null;
}

// ── Unlock answers ───────────────────────────────────────────────────────────────────────────────────────────────

export type UnlockReason = "wrong" | "too_many" | "sign_in_again" | "no_pin" | "current_needed";
export interface PinAnswer {
  ok: boolean;
  triesLeft: number;
  reason: UnlockReason | null;
}

/** Reads the database's answer; anything unexpected is treated as "sign in again" (the safe side). */
export function readPinAnswer(raw: unknown): PinAnswer {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const ok = r["ok"] === true;
  const tries = typeof r["tries_left"] === "number" ? Math.max(0, Math.min(PIN_TRIES, r["tries_left"])) : 0;
  const reasons: UnlockReason[] = ["wrong", "too_many", "sign_in_again", "no_pin", "current_needed"];
  const reason = reasons.find((x) => x === r["reason"]) ?? (ok ? null : "sign_in_again");
  return { ok, triesLeft: ok ? PIN_TRIES : tries, reason: ok ? null : reason };
}

/** What the lock screen does after an answer. */
export type LockStep =
  | { kind: "open" }
  | { kind: "wrong"; message: string }
  | { kind: "sign_out"; why: "pin" | "daily" };

export function nextLockStep(a: PinAnswer): LockStep {
  if (a.ok) return { kind: "open" };
  if (a.reason === "sign_in_again" || a.reason === "no_pin") return { kind: "sign_out", why: "daily" };
  if (a.reason === "too_many" || a.triesLeft <= 0) return { kind: "sign_out", why: "pin" };
  return { kind: "wrong", message: wrongPinMessage(a.triesLeft) };
}

export function wrongPinMessage(triesLeft: number): string {
  if (triesLeft <= 1) return "Wrong PIN. One try left, then you must sign in with your password.";
  return `Wrong PIN. ${triesLeft} tries left.`;
}

// ── Status from the database ─────────────────────────────────────────────────────────────────────────────────────────

export interface QuickLockStatus {
  hasPin: boolean;
  triesLeft: number;
  blocked: boolean;
  fullSignInDue: boolean;
}

export function readStatus(raw: unknown): QuickLockStatus {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    hasPin: r["has_pin"] === true,
    triesLeft: typeof r["tries_left"] === "number" ? r["tries_left"] : 0,
    // Unknown means the safe answer
    blocked: r["blocked"] !== false,
    fullSignInDue: r["full_sign_in_due"] !== false,
  };
}

/**
 * How this session is protected while idle:
 * "lock"     PIN lock (database script applied, the person has a PIN, nothing blocked)
 * "sign_out" the old full sign-out (script not applied yet, no PIN chosen, or status unknown)
 * "full_sign_in" sign out now: blocked by wrong PINs, or the once-a-day sign-in is due
 */
export type IdleMode = "lock" | "sign_out" | "full_sign_in";

export function idleMode(status: QuickLockStatus | null): IdleMode {
  if (!status) return "sign_out";
  if (status.fullSignInDue || status.blocked) return "full_sign_in";
  return status.hasPin ? "lock" : "sign_out";
}

// ── Why someone was sent to the sign-in page ─────────────────────────────────────────────────────────────────────────

export type SignedOutReason = "idle" | "pin" | "daily" | "forgot";
export const SIGNED_OUT_REASONS: readonly SignedOutReason[] = ["idle", "pin", "daily", "forgot"];

export function signedOutMessage(reason: SignedOutReason): string {
  switch (reason) {
    case "idle":
      return `You were signed out after ${IDLE_LOCK_MINUTES} minutes with no activity.`;
    case "pin":
      return "Too many wrong PINs. Sign in with your password to carry on.";
    case "daily":
      return "Sign in again with your password. This is needed once a day.";
    case "forgot":
      return "Sign in with your password, then choose a new PIN.";
  }
}
