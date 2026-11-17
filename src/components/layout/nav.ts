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
  BarChart3,
  Settings,
  ShieldCheck,
  type LucideIcon,
  ShieldAlert,
  Moon,
} from "lucide-react";
import { getStaff } from "@/lib/auth";
import type { Role } from "@/lib/operations";

export interface NavItem {
  title: string;
  to: string;
  icon: LucideIcon;
  built?: boolean;
}

export const navItems: NavItem[] = [
  { title: "Overview", to: "/", icon: LayoutGrid, built: true },
  { title: "Front Desk", to: "/front-desk", icon: ConciergeBell, built: true },
  { title: "Calendar", to: "/calendar", icon: CalendarDays, built: true },
  { title: "Units", to: "/units", icon: BedDouble, built: true },
  { title: "Housekeeping", to: "/housekeeping", icon: Sparkles, built: true },
  { title: "Maintenance", to: "/maintenance", icon: Wrench, built: true },
  { title: "Reservations", to: "/reservations", icon: BookOpen },
  { title: "Finance", to: "/finance", icon: Wallet, built: true },
  { title: "Guests", to: "/guests", icon: Users },
  { title: "Reports", to: "/reports", icon: BarChart3 },
  { title: "Settings", to: "/settings", icon: Settings },
  { title: "Staff & Access", to: "/staff", icon: Users, built: true },
  { title: "Audit Log", to: "/audit", icon: ShieldCheck, built: true },
  { title: "Night Audit", to: "/night-audit", icon: Moon }, // Import Moon from lucide-react
  { title: "Control Centre", to: "/control-centre", icon: ShieldAlert }, // Import ShieldAlert from lucide-react
];
/** Navigation for front-line roles; a person with several of them sees the combined list. */
function frontLineNav(role: Role): NavItem[] {
  if (role === "Reception")
    return [
      { title: "Front Desk", to: "/front-desk", icon: ConciergeBell },
      { title: "Reservations", to: "/reservations", icon: BookOpen },
      { title: "Guests", to: "/guests", icon: Users, built: true },
      { title: "Payment Requests", to: "/finance/payment-requests", icon: Wallet },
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
  return navItems.filter(
    (item) =>
      (item.to !== "/settings" || role === "Owner") &&
      (!["/guests", "/reports"].includes(item.to) || role !== "Finance/Admin"),
  );
}

export function titleForPath(path: string) {
  if (path === "/") return "Overview";
  return navItems.find((n) => n.to !== "/" && path.startsWith(n.to))?.title ?? "";
}
