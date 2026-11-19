import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "../supabase";
import { SET_PASSWORD_PATH } from "../auth";
import { mapAuditRow } from "./audit";
import type { AuditRow } from "@/features/audit/describe";

/** Database role values, in the order they are offered on screen. */
export const STAFF_ROLES = [
  { value: "reception", label: "Reception", hint: "Bookings, check-in and check-out, taking payments" },
  { value: "housekeeping", label: "Housekeeping", hint: "Cleaning rooms and reporting faults, on a phone" },
  { value: "maintenance", label: "Maintenance", hint: "Fixing faults, on a phone" },
  { value: "manager", label: "Manager", hint: "Runs the day, approves discounts, assigns work" },
  { value: "finance", label: "Finance", hint: "Payments, invoices, reconciliation" },
  { value: "owner", label: "Owner", hint: "Everything, including staff accounts" },
] as const;
export type StaffRoleValue = (typeof STAFF_ROLES)[number]["value"];

export const roleLabel = (value: string) => STAFF_ROLES.find((r) => r.value === value)?.label ?? value;

/** Roles that must not be held by the same person (they would check their own payments). */
export function conflictingRoles(roles: readonly string[]) {
  return roles.includes("reception") && roles.includes("finance")
    ? "Reception and Finance together means one person records payments and also confirms them. Avoid this if you can."
    : null;
}

export interface TeamMember {
  id: string;
  name: string;
  roles: StaffRoleValue[];
  email: string | null;
  status: "active" | "invited" | "removed";
  invitedAt: string | null;
  lastSignInAt: string | null;
  twoStep: boolean;
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("staff-admin", { body });
  if (error) {
    // Surface the function's own plain-language message instead of a generic HTTP error
    if (error instanceof FunctionsHttpError) {
      const payload = await error.context.json().catch(() => null);
      throw new Error(payload?.error ?? "Something went wrong. Try again.");
    }
    throw new Error(error.message);
  }
  return data as T;
}

const redirectTo = () => `${window.location.origin}${SET_PASSWORD_PATH}`;

export async function listTeam() {
  return (await call<{ staff: TeamMember[] }>({ action: "list" })).staff.sort((a, b) =>
    a.status === b.status ? a.name.localeCompare(b.name) : a.status === "removed" ? 1 : b.status === "removed" ? -1 : 0,
  );
}

export const inviteStaff = (input: { email: string; fullName: string; roles: StaffRoleValue[] }) =>
  call<{ ok: true; id: string }>({ action: "invite", ...input, redirectTo: redirectTo() });

export const resendInvite = (staffId: string) =>
  call<{ ok: true }>({ action: "resend", staffId, redirectTo: redirectTo() });

export const setStaffAccess = (staffId: string, active: boolean) =>
  call<{ ok: true }>({ action: active ? "restore" : "remove", staffId });

export const resetTwoStep = (staffId: string) => call<{ ok: true; removed: number }>({ action: "reset_two_step", staffId });

/** Owner-only, enforced by the database function (keeps at least one owner). */
export async function setStaffRoles(staffId: string, roles: StaffRoleValue[]) {
  const { error } = await supabase.rpc("set_staff_roles", { p_staff_id: staffId, p_roles: roles });
  if (error) throw new Error(error.message);
}

/**
 * What changed for one person, newest first: roles, access, invitation sent again, two-step reset. Read from the
 * audit log, which only owner, manager and finance can read (others get an empty list from the database).
 */
export async function getStaffHistory(staffId: string, limit = 20): Promise<AuditRow[]> {
  const { data, error } = await supabase
    .from("audit_log")
    .select("id, at, actor_id, actor_name, action, table_name, old_data, new_data")
    .eq("row_id", staffId)
    .in("table_name", ["staff", "staff_admin"])
    .order("at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map(mapAuditRow);
}
