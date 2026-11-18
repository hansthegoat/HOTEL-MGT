/**
 * Error monitoring, off by default.
 *
 * A small dependency-free reporter (no Sentry package needed): it listens for uncaught errors
 * and unhandled promise rejections and POSTs a scrubbed JSON report to the URL in
 * VITE_ERROR_REPORT_URL. With that variable unset, initMonitoring() does nothing.
 * Any endpoint that accepts JSON works (a Sentry "envelope" proxy, a Supabase edge function, etc.).
 *
 * Privacy: guest names, emails and phone numbers must never leave the browser. Reports carry only
 * the error name, a scrubbed message and stack, the page path (no query string) and the app version.
 */

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// Any run of 7+ digits, optionally with spaces, dashes, dots, brackets or a leading +
const PHONE = /\+?\d[\d\s().-]{5,}\d/g;
const MAX_LEN = 2000;
const MAX_REPORTS = 10; // per page load, so a loop of errors cannot flood the endpoint

export function scrub(text: string): string {
  return text.replace(EMAIL, "[email]").replace(PHONE, "[number]").slice(0, MAX_LEN);
}

export interface ErrorReport {
  name: string;
  message: string;
  stack?: string | undefined;
  path: string;
  release?: string | undefined;
  at: string;
}

export function buildReport(error: unknown): ErrorReport {
  const e = error as { name?: unknown; message?: unknown; stack?: unknown } | null;
  const isObj = e !== null && typeof e === "object";
  const message = isObj && typeof e.message === "string" ? e.message : typeof error === "string" ? error : "Unknown error";
  return {
    name: isObj && typeof e.name === "string" ? e.name : "Error",
    message: scrub(message),
    stack: isObj && typeof e.stack === "string" ? scrub(e.stack) : undefined,
    path: typeof location !== "undefined" ? location.pathname : "",
    release: import.meta.env["VITE_APP_VERSION"] as string | undefined,
    at: new Date().toISOString(),
  };
}

let started = false;
let endpointInUse: string | undefined;
let sent = 0;

function send(error: unknown) {
  if (!endpointInUse || sent >= MAX_REPORTS) return;
  sent += 1;
  try {
    const body = JSON.stringify(buildReport(error));
    if (typeof navigator.sendBeacon === "function" && navigator.sendBeacon(endpointInUse, new Blob([body], { type: "text/plain" }))) return;
    void fetch(endpointInUse, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  } catch {
    /* reporting must never throw */
  }
}

/** Report an error caught by a React error boundary. Does nothing unless monitoring is on. */
export function reportError(error: unknown) {
  send(error);
}

/** Safe to call anywhere on the client; returns true only if reporting was switched on. */
export function initMonitoring(endpoint = import.meta.env["VITE_ERROR_REPORT_URL"] as string | undefined): boolean {
  if (!endpoint || started || typeof window === "undefined") return false;
  started = true;
  endpointInUse = endpoint;
  window.addEventListener("error", (ev) => send(ev.error ?? ev.message));
  window.addEventListener("unhandledrejection", (ev) => send(ev.reason));
  return true;
}

/** Test helper. */
export function _resetMonitoringForTests() {
  started = false;
  endpointInUse = undefined;
  sent = 0;
}
