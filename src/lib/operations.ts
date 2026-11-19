export const unitStatuses = [
  "Ready",
  "Occupied",
  "Dirty",
  "Cleaning",
  "Cleaned",
  "Maintenance",
  "Out of Service",
  "House Use",
  "Day Use",
] as const;
export type UnitStatus = (typeof unitStatuses)[number];
export const taskStatuses = ["Unassigned", "Assigned", "In Progress", "Cleaned", "Ready"] as const;
export type TaskStatus = (typeof taskStatuses)[number] | "Cancelled";
export const issueStatuses = ["New", "Assigned", "In Progress", "Blocked", "Resolved"] as const;
export type IssueStatus = (typeof issueStatuses)[number] | "Cancelled";
export const categories = [
  "Air conditioning",
  "Plumbing",
  "Electrical",
  "Furniture",
  "Cleanliness",
  "Other",
] as const;
export const priorities = ["Low", "Normal", "High", "Critical"] as const;
export type Priority = (typeof priorities)[number];
export const checklistLabels = [
  "Bed made with fresh linen",
  "Bathroom cleaned and sanitized",
  "Towels replaced",
  "Toiletries restocked",
  "Floor vacuumed / mopped",
  "Bins emptied",
];
export type Role =
  "Manager" | "Owner" | "Housekeeping" | "Maintenance" | "Reception" | "Finance/Admin";
export interface Photo {
  id: string;
  url: string;
  caption: string;
  created: string;
}
export interface Note {
  author: string;
  text: string;
  at: string;
}
export interface Event {
  text: string;
  at: string;
}
export interface OperationalUnit {
  id: string;
  name: string;
  type: string;
  status: UnitStatus;
  guest?: string | undefined;
  phone?: string | undefined;
  until?: string | undefined;
  nextArrival?: string | undefined;
  context: string;
  floor: number;
  capacity: number;
  amenities: string[];
  accessible: boolean;
  keys: number;
  keyGuest?: string | undefined;
  lostKey?: string | undefined;
  blockedAt?: string | undefined;
  blockReason?: string | undefined;
}
export interface CleaningTask {
  id: string;
  unitId: string;
  type: "Checkout" | "Stayover" | "Deep";
  status: TaskStatus;
  assignee?: string | undefined;
  priority: boolean;
  created: string;
  assigned?: string | undefined;
  started?: string | undefined;
  completed?: string | undefined;
  checks: boolean[];
  itemNotes: string[];
  itemPhotos: Photo[][];
  notes: Note[];
  photos: Photo[];
  activity: Event[];
  dnd?: boolean | undefined;
}
export interface MaintenanceIssue {
  id: string;
  /** Needed for photo file names (<property>/<issue>/<photo>.jpg). */
  propertyId?: string | undefined;
  unitId: string;
  category: string;
  priority: Priority;
  status: IssueStatus;
  assignee?: string | undefined;
  blocking: boolean;
  created: string;
  reporter: string;
  housekeeper: boolean;
  description: string;
  notes: Note[];
  photos: Photo[];
  activity: Event[];
  resolved?: string | undefined;
  resolution?: string | undefined;
  previousStatus?: UnitStatus | undefined;
}
export interface Operations {
  units: OperationalUnit[];
  tasks: CleaningTask[];
  issues: MaintenanceIssue[];
  inspectionRequired: boolean;
}
export interface IssueInput {
  unitId: string;
  category: string;
  priority: Priority;
  blocking: boolean;
  description: string;
  photos: Photo[];
}
export const isManager = (role: Role) => role === "Manager" || role === "Owner";
export function landingFor(role: Role) {
  if (role === "Reception") return "/front-desk";
  if (role === "Finance/Admin") return "/finance/payments";
  return role === "Housekeeping"
    ? "/housekeeping/my-tasks"
    : role === "Maintenance"
      ? "/maintenance"
      : "/";
}
/**
 * Placeholder screens ("not built yet"). Unreachable from the menu until built on Supabase; remove a prefix only
 * when its screen is real. A trailing slash means "strictly beneath" (so /staff/ hides
 * /staff/:id but not /staff itself); otherwise the path itself and everything under it.
 */
export const NOT_YET_BUILT = [
  "/finance/invoices",
  "/finance/credit-notes",
] as const;
/** Real screens that sit under a NOT_YET_BUILT prefix. */
const REAL_PATHS = ["/finance/payments", "/finance/refunds"] as const;
const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);
export function isNotYetBuilt(path: string) {
  if (REAL_PATHS.some((p) => under(path, p))) return false;
  return NOT_YET_BUILT.some((p) =>
    p.endsWith("/") ? path.startsWith(p) : under(path, p),
  );
}
export function canVisit(role: Role, path: string) {
  if (isNotYetBuilt(path)) return false;
  if (path.startsWith("/night-audit")) return isManager(role);
  if (path === "/guests" || path.startsWith("/guests/"))
    return ["Owner", "Manager", "Reception"].includes(role);
  // The team list needs owner or manager (the staff-admin function refuses anyone else); changes are owner only.
  if (path === "/staff" || path.startsWith("/staff/")) return isManager(role);
  // Inn details (owner edits), room prices (owner and manager edit) and the money rules.
  if (path === "/settings" || path.startsWith("/settings/")) return isManager(role);
  if (path === "/access-denied") return true;
  // The owner's exceptions list and the audit log: people who oversee the money and the team.
  if (path === "/attention" || path === "/audit" || path.startsWith("/audit/"))
    return ["Owner", "Manager", "Finance/Admin"].includes(role);
  // The extras price list and the guest register (ID numbers): owner and manager only
  if (path === "/extras" || path === "/guest-register") return isManager(role);
  // Adding and editing rooms: owner and manager only (the server enforces the same rule)
  if (path === "/units/new" || path === "/units/quick-add" || /^\/units\/[^/]+\/edit$/.test(path)) return isManager(role);
  if (role === "Finance/Admin") return true;
  if (role === "Reception")
    return (
      path === "/front-desk" ||
      path === "/calendar" ||
      path === "/reservations" ||
      path.startsWith("/reservations/") ||
      /^\/finance\/payments\/[^/]+$/.test(path)
    );
  if (isManager(role)) return true;
  if (role === "Housekeeping")
    return (
      path === "/units" ||
      /^\/units\/[^/]+$/.test(path) ||
      path === "/housekeeping/my-tasks" ||
      path.startsWith("/housekeeping/tasks/") ||
      path === "/maintenance/new"
    );
  return path === "/units" || /^\/units\/[^/]+$/.test(path) || path.startsWith("/maintenance");
}
/** True when ANY of the person's roles may open the path (people can hold several roles). */
export function canVisitAny(roles: readonly Role[], path: string) {
  return roles.some((role) => canVisit(role, path));
}
/**
 * Whether room rates may be shown on screen. Owner, Manager, Reception and Finance/Admin see them;
 * Housekeeping and Maintenance do not.
 *
 * This is a SCREEN rule only. The database still lets any signed-in staff member read units.rate.
 * Hiding the column from the database would be a separate, column-level change.
 */
export function canSeeRates(roles: readonly Role[]) {
  return roles.some((role) => role === "Owner" || role === "Manager" || role === "Reception" || role === "Finance/Admin");
}
export function visibleUnits(data: Operations, role: Role, name: string) {
  return role === "Housekeeping"
    ? data.units.filter((u) =>
        data.tasks.some(
          (t) =>
            t.unitId === u.id &&
            t.assignee === name &&
            t.status !== "Cancelled" &&
            t.status !== "Ready",
        ),
      )
    : data.units;
}
export function validateIssue(input: IssueInput) {
  return Boolean(
    input.unitId &&
    categories.some((c) => c === input.category) &&
    priorities.includes(input.priority) &&
    input.description.trim().length >= 10 &&
    input.description.length <= 500 &&
    input.photos.length <= 6,
  );
}
export const canReturn = (role: Role, text: string, reason: string) =>
  isManager(role) && text === "return to service" && reason.trim().length > 0;
export function applyIssue(data: Operations, issue: MaintenanceIssue): Operations {
  return {
    ...data,
    issues: [...data.issues, issue],
    units: data.units.map((u) =>
      u.id === issue.unitId && issue.blocking
        ? {
            ...u,
            status: "Out of Service",
            context: issue.description,
            blockedAt: issue.created,
            blockReason: issue.category,
          }
        : u,
    ),
  };
}
export function applyTask(data: Operations, task: CleaningTask): Operations {
  const target: UnitStatus | undefined =
    task.status === "In Progress"
      ? "Cleaning"
      : task.status === "Cleaned"
        ? "Cleaned"
        : task.status === "Ready"
          ? "Ready"
          : undefined;
  return {
    ...data,
    tasks: data.tasks.map((t) => (t.id === task.id ? task : t)),
    units: data.units.map((u) =>
      u.id === task.unitId &&
      target &&
      !["Out of Service", "Maintenance", "Occupied"].includes(u.status)
        ? {
            ...u,
            status: target,
            context:
              target === "Ready"
                ? "Available for sale tonight"
                : `${task.type} clean · ${task.assignee ?? "Unassigned"}`,
          }
        : u,
    ),
  };
}