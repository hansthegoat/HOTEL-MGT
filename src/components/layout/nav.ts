import {
  LayoutGrid,
  ConciergeBell,
  CalendarDays,
  BookOpen,
  Users,
  BedDouble,
  BrushCleaning,
  UserCog,
  Wrench,
  Wallet,
  BarChart3,
  Undo2,
  Landmark,
  type LucideIcon,
  Moon,
  Settings,
  Coffee,
  ClipboardList,
  BellRing,
} from "lucide-react";
import { getStaff } from "@/lib/auth";
import { canVisitAny, type Role } from "@/lib/operations";

export interface NavItem {
  title: string;
  to: string;
  icon: LucideIcon;
  built?: boolean;
}

/** In priority order: the top bar shows as many as fit and puts the rest under "More". */
export const navItems: NavItem[] = [
  { title: "Overview", to: "/", icon: LayoutGrid, built: true },
  { title: "Needs attention", to: "/attention", icon: BellRing, built: true },
  { title: "Today", to: "/front-desk", icon: ConciergeBell, built: true },
  { title: "Bookings", to: "/reservations", icon: BookOpen },
  { title: "Calendar", to: "/calendar", icon: CalendarDays, built: true },
  { title: "Housekeeping", to: "/housekeeping", icon: BrushCleaning, built: true },
  { title: "Maintenance", to: "/maintenance", icon: Wrench, built: true },
  { title: "Rooms", to: "/units", icon: BedDouble, built: true },
  { title: "Payments", to: "/finance/payments", icon: Wallet, built: true },
  { title: "Refunds", to: "/finance/refunds", icon: Undo2, built: true },
  { title: "Money overview", to: "/finance", icon: Landmark, built: true },
  { title: "Guests", to: "/guests", icon: Users },
  { title: "Staff", to: "/staff", icon: UserCog, built: true },
  { title: "Night audit", to: "/night-audit", icon: Moon },
  { title: "Guest register", to: "/guest-register", icon: ClipboardList, built: true },
  { title: "Extras price list", to: "/extras", icon: Coffee, built: true },
  { title: "Reports", to: "/reports", icon: BarChart3, built: true },
  { title: "Settings", to: "/settings", icon: Settings, built: true },
];
/** Navigation for front-line roles; a person with several of them sees the combined list. */
function frontLineNav(role: Role): NavItem[] {
  if (role === "Reception")
    return [
      { title: "Today", to: "/front-desk", icon: ConciergeBell },
      { title: "Bookings", to: "/reservations", icon: BookOpen },
      { title: "Calendar", to: "/calendar", icon: CalendarDays },
      { title: "Guests", to: "/guests", icon: Users, built: true },
    ];
  if (role === "Housekeeping")
    return [
      { title: "My rooms", to: "/housekeeping/my-tasks", icon: BrushCleaning },
      { title: "Rooms", to: "/units", icon: BedDouble },
      { title: "Report a fault", to: "/maintenance/new", icon: Wrench },
    ];
  if (role === "Maintenance")
    return [
      { title: "Issues", to: "/maintenance", icon: Wrench },
      { title: "Rooms", to: "/units", icon: BedDouble },
      { title: "My jobs", to: "/maintenance?mine=true", icon: Wrench },
    ];
  return [];
}

export function staffNav(): NavItem[] {
  const { role, roles } = getStaff();
  return staffNavFor(role, roles);
}

/** The menu for a given primary role and role list (pure, for tests). */
export function staffNavFor(role: Role, roles: readonly Role[]): NavItem[] {
  if (role === "Reception" || role === "Housekeeping" || role === "Maintenance") {
    const merged = new Map<string, NavItem>();
    for (const r of roles) for (const item of frontLineNav(r)) merged.set(item.to, item);
    return [...merged.values()];
  }
  return navItems.filter((item) => canVisitAny(roles, item.to));
}

/** Menu groups, by path, shared by the sidebar and the phone Menu sheet. */
export const NAV_GROUPS: { label: string; paths: string[] }[] = [
  { label: "Front desk", paths: ["/", "/attention", "/front-desk", "/reservations", "/calendar", "/guests", "/guest-register"] },
  { label: "Rooms", paths: ["/housekeeping", "/maintenance", "/units"] },
  { label: "Money", paths: ["/finance", "/finance/payments", "/finance/refunds", "/extras", "/night-audit", "/reports"] },
  { label: "Team", paths: ["/staff", "/settings"] },
];

/** Splits a menu into the groups above. Front-line staff (five items or fewer) see one plain list. */
export function groupedNav(items: NavItem[]) {
  if (items.length <= 5) return [{ label: "", items }];
  const out = NAV_GROUPS.map((g) => ({ label: g.label, items: items.filter((i) => g.paths.includes(i.to)) }));
  const rest = items.filter((i) => !NAV_GROUPS.some((g) => g.paths.includes(i.to)));
  if (rest.length) out.push({ label: "More", items: rest });
  return out.filter((g) => g.items.length);
}

const MONEY_TAB: NavItem = { title: "Money", to: "/finance", icon: Landmark };
const byPath = (to: string) => navItems.find((n) => n.to === to)!;

/**
 * The phone's bottom tabs (three, then More). Owner and manager: Overview, Today, Money (Calendar
 * if they cannot see money). Finance: Overview, Money, Payments. Reception: Today, Bookings,
 * Calendar. Housekeeping and maintenance keep their own first three.
 */
export function mobileTabsFor(role: Role, roles: readonly Role[]): NavItem[] {
  const can = (to: string) => canVisitAny(roles, to);
  if (role === "Owner" || role === "Manager")
    return [byPath("/"), byPath("/front-desk"), can("/finance") ? MONEY_TAB : byPath("/calendar")];
  if (role === "Finance/Admin") return [byPath("/"), MONEY_TAB, byPath("/finance/payments")];
  if (role === "Reception") return [byPath("/front-desk"), byPath("/reservations"), byPath("/calendar")].filter((t) => can(t.to));
  return staffNavFor(role, roles).slice(0, 3);
}

export function titleForPath(path: string) {
  if (path === "/") return "Overview";
  // The finance landing is "Money overview" in the menu; the pages beneath it keep the plain "Money".
  if (path.startsWith("/finance/") && !navItems.some((n) => n.to !== "/finance" && path.startsWith(n.to))) return "Money";
  return navItems.find((n) => n.to !== "/" && path.startsWith(n.to))?.title ?? "";
}
