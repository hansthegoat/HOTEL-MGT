import { roleLabel, type TeamMember } from "@/lib/api/staff";

/** "Reception", "Reception and Manager", "Reception, Finance and Manager". */
export function rolesWords(roles: readonly string[]): string {
  const words = roles.map(roleLabel);
  if (words.length === 0) return "no role";
  if (words.length === 1) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** The read-back before roles change, or null when nothing changes. */
export function roleChangeReadback(name: string, before: readonly string[], after: readonly string[]): string | null {
  const same = [...before].sort().join() === [...after].sort().join();
  if (same || after.length === 0) return null;
  return `Change ${name} from ${rolesWords(before)} to ${rolesWords(after)}.`;
}

/**
 * Why a roles change is not allowed, or null. Mirrors set_staff_roles (phase4_settings.sql) so the person sees
 * the reason before saving: at least one role; you cannot drop your own Owner role; the last owner who can sign in
 * keeps the Owner role.
 */
export function whyCannotChangeRoles(
  member: Pick<TeamMember, "id" | "roles" | "status">,
  next: readonly string[],
  meId: string,
  team: readonly Pick<TeamMember, "id" | "roles" | "status">[],
): string | null {
  if (next.length === 0) return "Choose at least one role.";
  const losingOwner = member.roles.includes("owner") && !next.includes("owner");
  if (!losingOwner) return null;
  if (member.id === meId) return "You cannot take the Owner role away from yourself. Ask another owner.";
  const otherOwners = team.filter((m) => m.id !== member.id && m.status !== "removed" && m.roles.includes("owner"));
  if (member.status !== "removed" && otherOwners.length === 0) return "There must always be at least one owner who can sign in.";
  return null;
}

/** Why this person's access cannot be removed, or null. */
export function whyCannotRemove(
  member: Pick<TeamMember, "id" | "roles" | "status">,
  meId: string,
  team: readonly Pick<TeamMember, "id" | "roles" | "status">[],
): string | null {
  if (member.id === meId) return "You cannot remove your own access.";
  if (member.roles.includes("owner") && !team.some((m) => m.id !== member.id && m.status !== "removed" && m.roles.includes("owner")))
    return "There must always be at least one owner who can sign in.";
  return null;
}
