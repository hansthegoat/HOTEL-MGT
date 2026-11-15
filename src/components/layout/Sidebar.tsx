import { Link, useRouterState } from "@tanstack/react-router";
import { motion } from "motion/react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { staffNav } from "./nav";
import { useOperations } from "@/features/operations/use-operations";
import { UserMenu } from "./UserMenu";
import { Wordmark } from "@/components/shared/Wordmark";
import { springs } from "@/lib/motion";
import { cn, PROPERTY_NAME } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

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
      animate={{ width: collapsed ? 64 : 240 }}
      transition={springs.snappy}
      className="sticky top-0 z-30 flex h-dvh shrink-0 flex-col overflow-hidden border-r border-border bg-sidebar"
    >
      <div className="flex h-14 items-center px-4">
        {collapsed ? (
          <span className="mx-auto font-serif text-[20px]">{PROPERTY_NAME[0]}</span>
        ) : (
          <Wordmark className="text-[20px] whitespace-nowrap" />
        )}
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-2" aria-label="Main">
        <ul className="flex flex-col gap-0.5">
          {staffNav().map((item) => {
            const active = isActive(item.to);
            const link = (
              <Link
                to={item.to}
                className={cn(
                  "relative flex h-8 items-center gap-2 rounded-md px-2 text-[14px] transition-colors",
                  active
                    ? "bg-hover font-medium text-foreground"
                    : "text-muted-foreground hover:bg-hover hover:text-foreground",
                  collapsed && "justify-center px-0",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="nav-active"
                    transition={springs.snappy}
                    className="absolute -left-3 top-1.5 bottom-1.5 w-0.5 rounded-r bg-accent"
                  />
                )}
                <item.icon className="size-[18px] shrink-0" strokeWidth={1.5} />
                {!collapsed && <span className="truncate">{item.title}</span>}
                {!collapsed && ["/housekeeping", "/maintenance"].includes(item.to) && (
                  <span
                    className={cn(
                      "num ml-auto rounded-full px-1.5 text-xs",
                      item.to === "/housekeeping"
                        ? "bg-warning/10 text-warning"
                        : "bg-danger/10 text-danger",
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
