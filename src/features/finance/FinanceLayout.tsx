import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { getStaff } from "@/lib/auth";
import { useFinance, useFinanceNotifications } from "./use-finance";
import { Button } from "@/components/ui/button";
const links = [
  ["Dashboard", "/finance"],
  ["Payments", "/finance/payments"],
  ["Payment requests", "/finance/payment-requests"],
  ["Outstanding", "/finance/outstanding"],
  ["Reconciliation", "/finance/reconciliation"],
  ["Exceptions", "/finance/exceptions"],
  ["Refunds", "/finance/refunds"],
  ["Tax invoices", "/finance/invoices"],
  ["Credit notes", "/finance/credit-notes"],
] as const;
export function FinanceLayout() {
  const q = useFinance();
  useFinanceNotifications(q.data);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const role = getStaff().role;
  return (
    <>
      <nav
        aria-label="Finance"
        className="mb-6 flex gap-1 overflow-x-auto border-b border-border pb-3"
      >
        {links
          .filter(([_, url]) => role !== "Reception" || url === "/finance/payment-requests")
          .map(([title, url]) => (
            <Button
              key={url}
              asChild
              variant={
                path === url || (url !== "/finance" && path.startsWith(url)) ? "secondary" : "ghost"
              }
              size="sm"
            >
              <Link to={url}>
                {title}
                {url === "/finance/exceptions" &&
                  q.data?.exceptions.some((e) => e.status !== "Resolved") && (
                    <span className="size-1.5 rounded-full bg-warning" />
                  )}
              </Link>
            </Button>
          ))}
      </nav>
      <Outlet />
    </>
  );
}
