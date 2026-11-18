import { canVisit, canVisitAny, isNotYetBuilt, type Role } from "@/lib/operations";

export type AccessDecision = "allow" | "not-built" | "denied";

/**
 * What the shell does with a path. Role logic is canVisit's, unchanged. The only addition:
 * planned screens ("not built yet") show their placeholder instead of silently bouncing,
 * and every other blocked path goes to the access-denied page.
 */
export function accessDecision(roles: readonly Role[], path: string): AccessDecision {
  if (canVisitAny(roles, path)) return "allow";
  if (isNotYetBuilt(path)) return "not-built";
  return "denied";
}

const ALL_ROLES: Role[] = ["Owner", "Manager", "Finance/Admin", "Reception", "Housekeeping", "Maintenance"];
const PLAIN: Record<Role, string> = {
  Owner: "owners",
  Manager: "managers",
  "Finance/Admin": "finance staff",
  Reception: "reception",
  Housekeeping: "housekeeping",
  Maintenance: "maintenance",
};

/** Roles that may open a path, in plain words: "managers and owners". Empty when unknown. */
export function rolesPhrase(path: string | undefined): string {
  if (!path || !path.startsWith("/")) return "";
  const names = ALL_ROLES.filter((r) => canVisit(r, path)).map((r) => PLAIN[r]);
  if (names.length === 0 || names.length === ALL_ROLES.length) return "";
  if (names.length === 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
