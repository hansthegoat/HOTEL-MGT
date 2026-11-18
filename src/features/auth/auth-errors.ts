import { isNetworkError } from "@/lib/errors";

/** Thrown when sign-in worked but there is no staff profile (account removed or never set up). */
export class AccountRemovedError extends Error {
  constructor() {
    super("No staff profile for this account");
    this.name = "AccountRemovedError";
  }
}

export const SIGN_IN_MESSAGES = {
  wrong: "Wrong email or password. Check them and try again.",
  tooMany: "Too many tries. Wait a minute and try again.",
  offline: "No internet. Check your connection and try again.",
  removed: "This account is switched off. Ask your manager.",
  generic: "We couldn't sign you in. Try again.",
} as const;

type ErrorLike = { code?: unknown; message?: unknown; status?: unknown };

/**
 * Plain words for a sign-in failure. A wrong email and a wrong password always read the same, so
 * the screen never tells a stranger whether an email belongs to staff.
 */
export function signInErrorMessage(err: unknown): string {
  if (err instanceof AccountRemovedError) return SIGN_IN_MESSAGES.removed;
  if (isNetworkError(err)) return SIGN_IN_MESSAGES.offline;
  const e = (err && typeof err === "object" ? err : {}) as ErrorLike;
  const code = typeof e.code === "string" ? e.code : "";
  const text = typeof e.message === "string" ? e.message : "";
  if (e.status === 429 || code === "over_request_rate_limit" || code === "over_email_send_rate_limit") {
    return SIGN_IN_MESSAGES.tooMany;
  }
  if (code === "user_banned" || /banned|disabled|deactivated/i.test(text)) return SIGN_IN_MESSAGES.removed;
  // Not-confirmed and unknown-user both read as "wrong" so an email is never confirmed to exist
  if (
    code === "invalid_credentials" ||
    code === "email_not_confirmed" ||
    code === "user_not_found" ||
    /invalid login credentials|email not confirmed/i.test(text)
  ) {
    return SIGN_IN_MESSAGES.wrong;
  }
  return SIGN_IN_MESSAGES.generic;
}

/** True when the failure is "wrong email or password" (the form shakes for this one). */
export function isWrongPassword(err: unknown) {
  return signInErrorMessage(err) === SIGN_IN_MESSAGES.wrong;
}

/** Plain words for a failed password change. */
export function passwordChangeErrorMessage(err: unknown): string {
  if (isNetworkError(err)) return SIGN_IN_MESSAGES.offline;
  const e = (err && typeof err === "object" ? err : {}) as ErrorLike;
  const code = typeof e.code === "string" ? e.code : "";
  if (code === "same_password") return "Choose a password you have not used before.";
  if (code === "weak_password") return "That password is too easy to guess. Try a longer one.";
  if (code === "reauthentication_needed" || e.status === 401 || e.status === 403) {
    return "For your safety, sign out, sign in again, then change your password.";
  }
  if (e.status === 429 || code === "over_request_rate_limit") return SIGN_IN_MESSAGES.tooMany;
  return "We couldn't change your password. Nothing was changed. Try again.";
}
