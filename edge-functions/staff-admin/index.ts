// Supabase Edge Function: staff-admin
// Owner-only staff management that needs the admin (service-role) key, which must never reach the
// browser: invite, resend invite, remove/restore access, reset two-step sign-in, and listing staff
// with their sign-in status.
//
// Every request is checked with the CALLER's session: the database function has_staff_role()
// confirms an active owner who passed two-step sign-in. Profile changes run through owner-only
// SQL functions with the caller's session, so the audit log records the owner as the actor.
//
// Deploy (from a scratch workdir copy, see docs/database/README-style notes in the PR):
//   supabase functions deploy staff-admin --remote=<ref> --use-api --no-verify-jwt
// (--no-verify-jwt because this function verifies the session itself, for clear error messages)

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.119.0";

const ROLES = ["owner", "manager", "reception", "housekeeping", "maintenance", "finance"] as const;
type DbRole = (typeof ROLES)[number];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (status: number, message: string) => json(status, { error: message });

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function env(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

async function isOwner(userClient: SupabaseClient) {
  const { data, error } = await userClient.rpc("has_staff_role", { roles: ["owner"] });
  return !error && data === true;
}

/**
 * Writes an audit entry (as the caller) for actions that change no table row: invitation sent again, two-step
 * reset. Best effort: until phase4_settings.sql is applied the function is missing, and the action itself has
 * already happened, so a failure here is logged and never turned into an error for the person.
 */
async function auditStaffEvent(userClient: SupabaseClient, staffId: string, event: "invite_resent" | "two_step_reset") {
  const { error } = await userClient.rpc("audit_staff_event", { p_staff_id: staffId, p_event: event });
  if (error) console.error("staff-admin audit entry not written", event, error.message);
}

async function isOwnerOrManager(userClient: SupabaseClient) {
  const { data, error } = await userClient.rpc("has_staff_role", { roles: ["owner", "manager"] });
  return !error && data === true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail(405, "Use POST");

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return fail(401, "Sign in first");

  const url = env("SUPABASE_URL");
  const userClient = createClient(url, env("SUPABASE_ANON_KEY"), {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const admin = createClient(url, env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

  const { data: caller, error: callerError } = await userClient.auth.getUser();
  if (callerError || !caller.user) return fail(401, "Your session has expired. Sign in again.");

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail(400, "Invalid request");
  }
  const action = String(body.action ?? "");

  try {
    // ── List staff with sign-in status (owner or manager) ──────────────────────────────────
    if (action === "list") {
      if (!(await isOwnerOrManager(userClient))) return fail(403, "Only the owner or a manager can see the team");
      const { data: staff, error } = await admin.from("staff").select("id, full_name, roles, active, created_at");
      if (error) throw error;
      const { data: users, error: usersError } = await admin.auth.admin.listUsers({ perPage: 1000 });
      if (usersError) throw usersError;
      const byId = new Map(users.users.map((u) => [u.id, u]));
      return json(200, {
        staff: (staff ?? []).map((s) => {
          const u = byId.get(s.id);
          const twoStep = (u?.factors ?? []).some((f) => f.status === "verified");
          return {
            id: s.id,
            name: s.full_name,
            roles: s.roles,
            email: u?.email ?? null,
            status: !s.active ? "removed" : u?.last_sign_in_at ? "active" : "invited",
            invitedAt: u?.invited_at ?? null,
            lastSignInAt: u?.last_sign_in_at ?? null,
            twoStep,
          };
        }),
      });
    }

    // Everything below changes access: owner only
    if (!(await isOwner(userClient))) {
      return fail(403, "Only the owner can do this. If you are the owner, sign in again with your phone code.");
    }

    // ── Invite a new person ─────────────────────────────────────────────────────────────────
    if (action === "invite") {
      const email = String(body.email ?? "").trim().toLowerCase();
      const fullName = String(body.fullName ?? "").trim();
      const roles = Array.isArray(body.roles) ? (body.roles as unknown[]).map(String) : [];
      const redirectTo = String(body.redirectTo ?? "");
      if (!EMAIL.test(email)) return fail(400, "Enter a valid email address");
      if (fullName.length < 2) return fail(400, "Enter the person's full name");
      if (!roles.length || !roles.every((r): r is DbRole => (ROLES as readonly string[]).includes(r))) {
        return fail(400, "Choose at least one role");
      }
      if (roles.includes("owner")) return fail(400, "Add owners by changing roles after they join");

      const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
        redirectTo: redirectTo || undefined,
        data: { full_name: fullName },
      });
      if (inviteError) {
        const taken = /already been registered|already exists|email_exists/i.test(inviteError.message);
        return fail(taken ? 409 : 400, taken ? "Someone already has an account with this email" : inviteError.message);
      }

      const { error: profileError } = await userClient.rpc("create_staff_profile", {
        p_id: invited.user.id,
        p_full_name: fullName,
        p_roles: roles,
      });
      if (profileError) {
        // Don't leave a login without a staff record behind
        await admin.auth.admin.deleteUser(invited.user.id);
        return fail(400, profileError.message);
      }
      return json(200, { ok: true, id: invited.user.id });
    }

    const staffId = String(body.staffId ?? "");
    if (!staffId) return fail(400, "Choose a staff member");
    const { data: target, error: targetError } = await admin.auth.admin.getUserById(staffId);
    if (targetError || !target.user) return fail(404, "Staff member not found");

    // ── Resend an invitation that hasn't been used yet ──────────────────────────────────────
    if (action === "resend") {
      if (target.user.last_sign_in_at) return fail(400, "This person has already signed in. Use Forgot password instead.");
      const { error } = await admin.auth.admin.inviteUserByEmail(target.user.email!, {
        redirectTo: String(body.redirectTo ?? "") || undefined,
      });
      if (error) return fail(400, error.message);
      await auditStaffEvent(userClient, staffId, "invite_resent");
      return json(200, { ok: true });
    }

    // ── Remove access (keeps history) / restore access ──────────────────────────────────────
    if (action === "remove" || action === "restore") {
      const active = action === "restore";
      const { error } = await userClient.rpc("set_staff_active", { p_id: staffId, p_active: active });
      if (error) return fail(400, error.message);
      // Banned accounts cannot sign in or refresh a session; ~100 years = until restored
      const { error: banError } = await admin.auth.admin.updateUserById(staffId, {
        ban_duration: active ? "none" : "876000h",
      });
      if (banError) return fail(500, banError.message);
      return json(200, { ok: true });
    }

    // ── Lost phone: remove their authenticator so they set it up again ──────────────────────
    if (action === "reset_two_step") {
      if (staffId === caller.user.id) return fail(400, "Ask another owner to reset your own two-step sign-in");
      const { data: factors, error } = await admin.auth.admin.mfa.listFactors({ userId: staffId });
      if (error) return fail(400, error.message);
      for (const f of factors.factors) {
        const { error: deleteError } = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: staffId });
        if (deleteError) return fail(400, deleteError.message);
      }
      await auditStaffEvent(userClient, staffId, "two_step_reset");
      return json(200, { ok: true, removed: factors.factors.length });
    }

    return fail(400, "Unknown action");
  } catch (e) {
    console.error("staff-admin failed", e);
    return fail(500, "Something went wrong. Try again.");
  }
});
