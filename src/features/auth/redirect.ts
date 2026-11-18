import { canVisitAny, landingFor, type Role } from "@/lib/operations";

const AUTH_PATHS = ["/login", "/two-step", "/set-password", "/forgot-password", "/access-denied"];

/** Every signed-in person may open their own account page. */
export const ALWAYS_ALLOWED_PATHS = ["/account"];

/**
 * Returns a same-site path (with its query) if `raw` is one, else null.
 * Rejects other sites, "//host", backslashes, "javascript:" and the sign-in pages themselves.
 */
export function safeInternalPath(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 2000) return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  if (raw.includes("\\") || [...raw].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return null;
  let url: URL;
  try {
    url = new URL(raw, "http://internal.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "http://internal.invalid") return null;
  if (AUTH_PATHS.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`))) return null;
  return `${url.pathname}${url.search}`;
}

/** Where to send someone after sign-in: back to where they were if their role may open it, else home. */
export function postSignInPath(raw: unknown, staff: { role: Role; roles: readonly Role[] }): string {
  const path = safeInternalPath(raw);
  if (path) {
    const pathname = path.split("?")[0] ?? path;
    if (ALWAYS_ALLOWED_PATHS.includes(pathname) || canVisitAny(staff.roles, pathname)) {
      // "/" for a role whose landing page is elsewhere (e.g. Reception) is not "where they were"
      if (pathname !== "/" || landingFor(staff.role) === "/") return path;
    }
  }
  return landingFor(staff.role);
}

/** Search params for /login or /two-step that remember where the person was. */
export function redirectSearch(path: string, search = ""): { redirect?: string } {
  const full = `${path}${search}`;
  return path === "/" || !safeInternalPath(full) ? {} : { redirect: full };
}
