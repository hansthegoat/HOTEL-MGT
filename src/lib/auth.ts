import { supabase } from "./supabase";
import type { Role } from "./operations";

export const SPLASH_EVENT = "hms:splash";

export interface Staff {
  name: string;
  firstName: string;
  /** Highest-privilege role; drives the landing page and older single-role checks. */
  role: Role;
  /** Every role this person holds (a small team may combine several). */
  roles: Role[];
  email: string;
}

// Highest privilege first: the first match is the person's primary role
const ROLE_PRIORITY: Role[] = ["Owner", "Manager", "Finance/Admin", "Reception", "Maintenance", "Housekeeping"];

// Database role values -> UI Role. Explicit so "finance/admin" maps to "Finance/Admin".
const ROLE_MAP: Record<string, Role> = {
  manager: "Manager",
  owner: "Owner",
  housekeeping: "Housekeeping",
  maintenance: "Maintenance",
  reception: "Reception",
  "finance/admin": "Finance/Admin",
  finance: "Finance/Admin",
  admin: "Finance/Admin",
};

function toRole(value: unknown): Role | null {
  if (typeof value !== "string") return null;
  return ROLE_MAP[value.trim().toLowerCase()] ?? null;
}

// The signed-in staff profile, loaded once by the `_shell` layout before it renders children.
let cachedStaff: Staff | null = null;

/** True when Supabase has an active session. */
export async function isAuthed(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const { data } = await supabase.auth.getSession();
  return Boolean(data.session);
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
  cachedStaff = null;
  window.dispatchEvent(new Event(SPLASH_EVENT));
  return data.user;
}

export async function signOut() {
  cachedStaff = null;
  window.localStorage.removeItem("hms_mock_role"); // clean up old mock data
  await supabase.auth.signOut();
}

/** Where password-reset and invitation emails send people back to. */
export const SET_PASSWORD_PATH = "/set-password";

/** Emails a one-time link to set a new password. Resolves the same whether or not the account exists. */
export async function requestPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}${SET_PASSWORD_PATH}`,
  });
  if (error) throw new Error(error.message);
}

/** True when the page was opened from a valid reset/invite link (Supabase signs the person in from it). */
export async function hasRecoverySession(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const { data } = await supabase.auth.getSession();
  return Boolean(data.session);
}

export async function setNewPassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw new Error(error.message);
}

/** Re-checks the current user's password (used by sensitive-settings re-auth). */
export async function verifyPassword(password: string): Promise<boolean> {
  const email = cachedStaff?.email;
  if (!email || !password) return false;
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return !error;
}

/** Fetches the signed-in user's staff profile from the database and caches it. */
export async function loadStaff(): Promise<Staff | null> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) {
    cachedStaff = null;
    return null;
  }

  const { data: staff, error } = await supabase
    .from("staff")
    .select("*")
    .eq("id", session.user.id)
    .single();

  if (error || !staff) {
    console.error("Could not fetch staff profile", error);
    cachedStaff = null;
    return null;
  }

  // `roles` (several per person) is the source of truth; fall back to the single `role` column
  const rawRoles: unknown[] = Array.isArray(staff.roles) && staff.roles.length ? staff.roles : [staff.role];
  const roles = ROLE_PRIORITY.filter((r) => rawRoles.some((raw) => toRole(raw) === r));
  const role = roles[0];
  if (!role) {
    console.error(`Unknown staff roles "${rawRoles.join(", ")}"`);
    cachedStaff = null;
    return null;
  }

  const name = String(staff.full_name ?? "").trim() || session.user.email || "Staff";
  cachedStaff = {
    name,
    firstName: name.split(" ")[0] ?? name,
    role,
    roles,
    email: session.user.email ?? "",
  };
  return cachedStaff;
}

/**
 * The signed-in staff profile. Synchronous: only valid inside the `_shell` layout,
 * which awaits `loadStaff()` before rendering anything that calls this.
 */
export function getStaff(): Staff {
  if (!cachedStaff) {
    throw new Error("getStaff() called before the staff profile was loaded. Call loadStaff() first.");
  }
  return cachedStaff;
}
