import { supabase } from "../supabase";

/** SQLSTATE raised by verify_my_pin after 5 wrong tries: sign the person out completely. */
export const PIN_LOCKED_OUT_CODE = "HMS02";
export const MAX_PIN_TRIES = 5;

/** True when the screen-lock functions are not in the database yet (PostgREST PGRST202, Postgres 42883). */
export function isMissingFunction(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === "PGRST202" || code === "42883";
}

let unavailable = false;
let warned = false;

/** Turns the lock feature off for this page load and logs one warning. */
export function markScreenLockUnavailable() {
  unavailable = true;
  if (!warned) {
    warned = true;
    console.warn("Screen lock is off: its database functions are not installed yet (docs/database/phase1_screen_lock.sql).");
  }
}

export function isScreenLockAvailable() {
  return !unavailable;
}

/** Runs an RPC; when the function does not exist yet, disables the feature and resolves to `fallback`. */
async function call<T>(fn: string, args: Record<string, unknown> | undefined, fallback: T): Promise<T> {
  if (unavailable) return fallback;
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    if (isMissingFunction(error)) {
      markScreenLockUnavailable();
      return fallback;
    }
    throw error;
  }
  return data as T;
}

/** Does this person have a PIN yet? `null` means the lock feature is not installed. */
export async function hasPin(): Promise<boolean | null> {
  const result = await call<boolean | null>("has_pin", undefined, null);
  return unavailable ? null : Boolean(result);
}

/** Chooses or changes the signed-in person's own PIN (4 to 6 digits). */
export async function setMyPin(pin: string): Promise<void> {
  await call("set_my_pin", { p_pin: pin }, undefined);
}

export type PinCheck = { ok: true } | { ok: false; triesLeft: number; signedOut: boolean };

/** Checks the PIN on the server. After 5 wrong tries (or when already blocked) `signedOut` is true. */
export async function verifyMyPin(pin: string): Promise<PinCheck> {
  let ok: boolean;
  try {
    ok = await call<boolean>("verify_my_pin", { p_pin: pin }, true);
  } catch (error) {
    if ((error as { code?: string } | null)?.code === PIN_LOCKED_OUT_CODE) {
      return { ok: false, triesLeft: 0, signedOut: true };
    }
    throw error;
  }
  if (ok) return { ok: true };
  const triesLeft = await call<number>("pin_tries_left", undefined, MAX_PIN_TRIES);
  return { ok: false, triesLeft, signedOut: triesLeft <= 0 };
}

/** Writes "locked" to the audit log. Never blocks the lock itself. */
export async function recordScreenLock(): Promise<void> {
  try {
    await call("record_screen_lock", undefined, undefined);
  } catch {
    // The audit line is best effort; the screen is locked either way
  }
}
