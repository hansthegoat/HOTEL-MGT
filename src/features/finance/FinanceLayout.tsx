import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { getStaff } from "@/lib/auth";
import { canVisitAny } from "@/lib/operations";
import { cn } from "@/lib/utils";

const TABS = [
  { to: "/finance", label: "Overview" },
  { to: "/finance/payments", label: "Payments" },
  { to: "/finance/outstanding", label: "Still owed" },
  { to: "/finance/reconciliation", label: "Payouts" },
  { to: "/finance/exceptions", label: "Exceptions" },
  { to: "/finance/refunds", label: "Refunds" },
] as const;

/** A row of tabs across the finance screens, for the people who may open more than one of them. */
export function FinanceLayout() {
  const { roles } = getStaff();
  const path = useRouterState({ select: (s) => s.location.pathname }).replace(/\/$/, "") || "/";
  const tabs = TABS.filter((t) => canVisitAny(roles, t.to));
  const current = [...tabs].reverse().find((t) => path === t.to || path.startsWith(`${t.to}/`));
  return (
    <>
      {tabs.length > 1 && (
        <nav aria-label="Money" className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {tabs.map((t) => {
            const on = current?.to === t.to;
            return (
              <Link
                key={t.to}
                to={t.to}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "inline-flex h-11 shrink-0 items-center rounded-full px-4 text-[15px] font-semibold ring-1 transition-[background-color,transform] duration-150 active:scale-[0.97]",
                  on ? "bg-foreground text-background ring-foreground" : "bg-card text-foreground ring-border hover:bg-hover",
                )}
              >
                {t.label}
              </Link>
            );
          })}
        </nav>
      )}
      <Outlet />
    </>
  );
}
