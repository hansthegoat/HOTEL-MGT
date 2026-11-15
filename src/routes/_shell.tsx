import { createFileRoute, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { isAuthed, getStaff } from "@/lib/auth";
import { canVisit, landingFor } from '@/lib/operations';

export const Route = createFileRoute("/_shell")({ component: ShellLayout });

function ShellLayout() {
  const navigate = useNavigate();
  const path = useRouterState({select:s=>s.location.pathname});
  const allowed = canVisit(getStaff().role,path);
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (isAuthed()) { if (!allowed) { setOk(false); navigate({to:path.startsWith('/finance')?'/access-denied':landingFor(getStaff().role),replace:true}); } else setOk(true); }
    else navigate({ to: "/login", replace: true });
  }, [navigate, allowed, path]);
  // Client-side mock guard only; Phase 7 server authorization is the source of truth.
  if (!ok || !allowed) return null;
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
