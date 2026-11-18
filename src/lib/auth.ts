import { supabase } from "./supabase";
import type { Role } from "./operations";

export const SPLASH_EVENT = "hms:splash";

export interface Staff {
  /** Auth user id (also the staff row id). */
  id: string;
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
  // Throw Supabase's own error (not a new Error) so the sign-in screen can read its code and status
  if (error) throw error;
  cachedStaff = null;
  window.dispatchEvent(new Event(SPLASH_EVENT));
  return data.user;
}

/** Signs out on this device only. */
export async function signOut() {
  cachedStaff = null;
  window.localStorage.removeItem("hms_mock_role"); // clean up old mock data
  await supabase.auth.signOut({ scope: "local" });
}

/** Signs out on every phone, tablet and computer this person is signed in on. */
export async function signOutEverywhere() {
  const { error } = await supabase.auth.signOut({ scope: "global" });
  if (error) throw error;
  cachedStaff = null;
  window.localStorage.removeItem("hms_mock_role");
}

// ── Two-step sign-in (authenticator app codes) ─────────────────────────────────────────────
/** Roles that handle money or staff: they must use a code from their phone as well as a password. */
export const TWO_STEP_ROLES: readonly Role[] = ["Owner", "Manager", "Finance/Admin"];

export function needsTwoStep(staff: Pick<Staff, "roles">) {
  return staff.roles.some((r) => TWO_STEP_ROLES.includes(r));
}

/** "ok" = this session passed the code step; "enroll" = no authenticator set up yet; "verify" = code needed. */
export type TwoStepState = "ok" | "enroll" | "verify";

export async function getTwoStepState(): Promise<TwoStepState> {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw new Error(error.message);
  if (data.currentLevel === "aal2") return "ok";
  return data.nextLevel === "aal2" ? "verify" : "enroll";
}

/** Starts authenticator setup; returns the QR image and the typed-in key for the phone app. */
export async function startTwoStepSetup() {
  // A setup abandoned half-way leaves an unverified factor that blocks a new one: clear it first
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const f of factors?.all ?? []) {
    if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}`,
  });
  if (error) throw new Error(error.message);
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

/** Checks a 6-digit code. With no factorId, uses the person's existing authenticator. */
export async function verifyTwoStepCode(code: string, factorId?: string) {
  let id = factorId;
  if (!id) {
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error) throw new Error(error.message);
    id = data.totp.find((f) => f.status === "verified")?.id;
    if (!id) throw new Error("No authenticator is set up for this account.");
  }
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: id, code: code.trim() });
  if (error) throw new Error("That code didn't work. Check the time on your phone and try the newest code.");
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
  if (error) throw error;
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
    id: session.user.id,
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
