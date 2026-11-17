import { Link, useRouterState } from "@tanstack/react-router";
import { motion } from "motion/react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { staffNav } from "./nav";
import { useOperations } from "@/features/operations/use-operations";
import { UserMenu } from "./UserMenu";
import { BrandMark, Wordmark } from "@/components/shared/Wordmark";
import { springs } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Short words that fit the narrow tablet rail without being cut off. */
const RAIL_LABELS: Record<string, string> = {
  Overview: "Home",
  "Front Desk": "Today",
  Calendar: "Calendar",
  Units: "Rooms",
  Housekeeping: "Cleaning",
  Maintenance: "Repairs",
  Reservations: "Bookings",
  Finance: "Money",
  Guests: "Guests",
  Reports: "Reports",
  Settings: "Settings",
  "Staff & Access": "Staff",
  "Audit Log": "Audit",
  "Night Audit": "Night",
  "Control Centre": "Control",
  "Payment Requests": "Payments",
  "My Tasks": "My tasks",
  "Report Issue": "Report",
  Issues: "Repairs",
  "My Work": "My work",
};

export function Sidebar({
  collapsed,
  onToggle,
  canExpand,
}: {
  collapsed: boolean;
  onToggle: () => void;
  canExpand: boolean;
}) {
  const { data } = useOperations();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const isActive = (to: string) => (to === "/" ? path === "/" : path.startsWith(to));

  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 92 : 240 }}
      transition={springs.snappy}
      className="surface-brand sticky top-0 z-30 flex h-dvh shrink-0 flex-col overflow-hidden"
    >
      <div className="flex h-16 items-center px-3">
        {collapsed ? (
          <BrandMark tone="cream" className="mx-auto" />
        ) : (
          <Wordmark tone="cream" className="text-[17px] whitespace-nowrap" />
        )}
      </div>
      <nav className={cn("flex-1 overflow-y-auto py-2", collapsed ? "px-2" : "px-3")} aria-label="Main">
        <ul className="flex flex-col gap-0.5">
          {staffNav().map((item) => {
            const active = isActive(item.to);
            const link = (
              <Link
                to={item.to}
                className={cn(
                  "relative flex items-center rounded-md transition-colors",
                  collapsed ? "h-14 flex-col justify-center gap-1 px-1 text-[11px]" : "h-10 gap-2.5 px-2.5 text-[14px]",
                  active
                    ? "font-semibold text-[var(--brand-maroon)]"
                    : "text-muted-foreground hover:bg-hover hover:text-foreground",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="nav-active"
                    transition={springs.snappy}
                    className="absolute inset-0 rounded-md bg-[var(--brand-cream)]"
                  />
                )}
                <item.icon className="relative size-[19px] shrink-0" strokeWidth={1.75} />
                {/* Icons always come with words, even in the narrow rail */}
                <span className={cn("relative truncate", collapsed && "max-w-full leading-tight")}>
                  {collapsed ? (RAIL_LABELS[item.title] ?? item.title) : item.title}
                </span>
                {!collapsed && ["/housekeeping", "/maintenance"].includes(item.to) && (
                  <span
                    className={cn(
                      "num relative ml-auto min-w-5 rounded-full bg-[var(--brand-cream)] px-1.5 text-center text-xs font-semibold",
                      item.to === "/housekeeping" ? "text-warning" : "text-danger",
                    )}
                  >
                    {item.to === "/housekeeping"
                      ? (data?.tasks.filter((t) => t.status === "Unassigned").length ?? 0)
                      : (data?.issues.filter((i) => i.status === "New" && !i.assignee).length ?? 0)}
                  </span>
                )}
              </Link>
            );
            return (
              <li key={item.to}>
                {collapsed ? (
                  <Tooltip>
                    <TooltipTrigger asChild>{link}</TooltipTrigger>
                    <TooltipContent side="right">{item.title}</TooltipContent>
                  </Tooltip>
                ) : (
                  link
                )}
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="flex flex-col gap-1 border-t border-border p-3">
        {canExpand && (
          <button
            onClick={onToggle}
            className={cn(
              "flex h-8 items-center gap-2 rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-hover hover:text-foreground",
              collapsed && "justify-center px-0",
            )}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen className="size-[18px]" strokeWidth={1.5} />
            ) : (
              <PanelLeftClose className="size-[18px]" strokeWidth={1.5} />
            )}
            {!collapsed && <span>Collapse</span>}
          </button>
        )}
        <UserMenu variant="card" collapsed={collapsed} />
      </div>
    </motion.aside>
  );
}
