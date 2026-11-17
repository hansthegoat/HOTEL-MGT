/** One place that turns any thrown value into a short, plain sentence for staff. */

export const NETWORK_MESSAGE = "Couldn't reach the server. Nothing was saved. Try again.";
export const GENERIC_MESSAGE = "Something went wrong. Check the screen before you try again.";

type ErrorLike = { code?: unknown; message?: unknown; name?: unknown; status?: unknown };

const NETWORK_TEXT =
  /failed to fetch|networkerror|network request failed|load failed|fetch failed|network error|timed? ?out|econn|enotfound/i;

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  if (err instanceof TypeError) return true; // fetch rejects with TypeError when the request never completes
  const e = err as ErrorLike | null;
  if (e && typeof e === "object") {
    if (e.name === "AbortError" || e.name === "TimeoutError") return true;
    if (typeof e.message === "string" && NETWORK_TEXT.test(e.message)) return true;
  }
  return false;
}

/** Plain-language message for an error from Supabase/PostgREST, fetch, or our own code. */
export function friendlyError(err: unknown): string {
  if (isNetworkError(err)) return NETWORK_MESSAGE;
  const e = err as ErrorLike | null;
  const code = e && typeof e === "object" && typeof e.code === "string" ? e.code : undefined;
  const message = e && typeof e === "object" && typeof e.message === "string" ? e.message : undefined;

  if (code === "42501" || code === "PGRST301" || e?.status === 401 || e?.status === 403) {
    return "You are not allowed to do this, or you need to sign in again.";
  }
  if (code === "PGRST116") return "That record could not be found. Refresh the screen.";
  // P0001 is a rule we wrote in the database (e.g. "Reservation is not confirmed"): its text is meant for people.
  if (code === "P0001" && message) return message;
  if (code) return GENERIC_MESSAGE;
  // Plain Error thrown by our own code carries an authored message.
  if (err instanceof Error && message) return message;
  return GENERIC_MESSAGE;
}
