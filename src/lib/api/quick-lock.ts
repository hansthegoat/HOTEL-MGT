import { supabase } from "@/lib/supabase";
import { readPinAnswer, readStatus, signedInAtFromMethods, type PinAnswer, type QuickLockStatus } from "@/features/account/quick-lock";

/** The database script (phase4_quick_lock.sql) is not applied yet. */
const missingFunction = (code: unknown) => code === "PGRST202" || code === "42883" || code === "PGRST205";

/**
 * Where the PIN lock stands for the signed-in person. Null when the database cannot answer
 * (script not applied, offline): the app then keeps the old full sign-out, which is always safe.
 */
export async function getQuickLockStatus(timeoutMs = 8000): Promise<QuickLockStatus | null> {
  try {
    const call = supabase.rpc("quick_lock_status");
    const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs));
    const res = await Promise.race([call, late]);
    if (!res) return null; // no answer in time: keep the old sign-out for this visit
    const { data, error } = res;
    if (error) {
      if (!missingFunction(error.code)) console.warn("Quick lock status unavailable", error.code);
      return null;
    }
    return readStatus(data);
  } catch {
    return null;
  }
}

/** Checks my PIN on the server. Throws only when the server could not be reached (nothing was counted then). */
export async function unlockWithPin(pin: string): Promise<PinAnswer> {
  const { data, error } = await supabase.rpc("unlock_with_pin", { p_pin: pin });
  if (error) throw error;
  return readPinAnswer(data);
}

/** Chooses or changes my PIN. A rule broken (too easy, wrong length) comes back as a P0001 error with plain words. */
export async function setMyPin(pin: string, currentPin?: string): Promise<PinAnswer> {
  const { data, error } = await supabase.rpc("set_my_pin", { p_pin: pin, p_current_pin: currentPin ?? null });
  if (error) throw error;
  return readPinAnswer(data);
}

/** When this session last proved who the person is (password or phone code). Read from the local token. */
export async function getSignedInAt(): Promise<Date | null> {
  try {
    const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error || !data) return null;
    return signedInAtFromMethods(data.currentAuthenticationMethods as unknown[]);
  } catch {
    return null;
  }
}
