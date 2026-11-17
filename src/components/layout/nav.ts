import {
  LayoutGrid,
  ConciergeBell,
  CalendarDays,
  BookOpen,
  Users,
  BedDouble,
  Sparkles,
  Wrench,
  Wallet,
  type LucideIcon,
  Moon,
} from "lucide-react";
import { getStaff } from "@/lib/auth";
import { canVisitAny, type Role } from "@/lib/operations";

export interface NavItem {
  title: string;
  to: string;
  icon: LucideIcon;
  built?: boolean;
}

export const navItems: NavItem[] = [
  { title: "Overview", to: "/", icon: LayoutGrid, built: true },
  { title: "Today", to: "/front-desk", icon: ConciergeBell, built: true },
  { title: "Calendar", to: "/calendar", icon: CalendarDays, built: true },
  { title: "Units", to: "/units", icon: BedDouble, built: true },
  { title: "Housekeeping", to: "/housekeeping", icon: Sparkles, built: true },
  { title: "Maintenance", to: "/maintenance", icon: Wrench, built: true },
  { title: "Bookings", to: "/reservations", icon: BookOpen },
  { title: "Finance", to: "/finance/payments", icon: Wallet, built: true },
  { title: "Guests", to: "/guests", icon: Users },
  { title: "Staff & Access", to: "/staff", icon: Users, built: true },
  { title: "Night Audit", to: "/night-audit", icon: Moon },
];
/** Navigation for front-line roles; a person with several of them sees the combined list. */
function frontLineNav(role: Role): NavItem[] {
  if (role === "Reception")
    return [
      { title: "Today", to: "/front-desk", icon: ConciergeBell },
      { title: "Bookings", to: "/reservations", icon: BookOpen },
      { title: "Guests", to: "/guests", icon: Users, built: true },
    ];
  if (role === "Housekeeping")
    return [
      { title: "My Tasks", to: "/housekeeping/my-tasks", icon: Sparkles },
      { title: "Units", to: "/units", icon: BedDouble },
      { title: "Report Issue", to: "/maintenance/new", icon: Wrench },
    ];
  if (role === "Maintenance")
    return [
      { title: "Issues", to: "/maintenance", icon: Wrench },
      { title: "Units", to: "/units", icon: BedDouble },
      { title: "My Work", to: "/maintenance?mine=true", icon: Wrench },
    ];
  return [];
}

export function staffNav(): NavItem[] {
  const { role, roles } = getStaff();
  if (role === "Reception" || role === "Housekeeping" || role === "Maintenance") {
    const merged = new Map<string, NavItem>();
    for (const r of roles) for (const item of frontLineNav(r)) merged.set(item.to, item);
    return [...merged.values()];
  }
  return navItems.filter((item) => canVisitAny(roles, item.to));
}

export function titleForPath(path: string) {
  if (path === "/") return "Overview";
  return navItems.find((n) => n.to !== "/" && path.startsWith(n.to))?.title ?? "";
}
