import { Outlet } from "@tanstack/react-router";

// Payments is the only built finance screen, so there is no tab bar yet. Add tabs back here
// as each skeleton is rebuilt on Supabase and removed from NOT_YET_BUILT.
export function FinanceLayout() {
  return <Outlet />;
}
