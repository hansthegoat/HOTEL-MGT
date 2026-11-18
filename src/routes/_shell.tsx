import { createFileRoute, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { getTwoStepState, isAuthed, loadStaff, needsTwoStep, type Staff } from "@/lib/auth";
import { accessDecision } from "@/components/system/access";

export const Route = createFileRoute("/_shell")({ component: ShellLayout });

function ShellLayout() {
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [staff, setStaff] = useState<Staff | null>(null);

  // 1. Load the signed-in staff profile once. Children only render after this,
  //    so synchronous getStaff() calls inside the shell are safe.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!(await isAuthed())) {
        if (!cancelled) navigate({ to: "/login", replace: true });
        return;
      }
      const current = await loadStaff();
      if (cancelled) return;
      if (!current) {
        // No staff row (or RLS blocked it) — send back to login
        navigate({ to: "/login", replace: true });
        return;
      }
      // Money and staff roles must have passed the phone-code step in this session
      if (needsTwoStep(current) && (await getTwoStepState()) !== "ok") {
        if (!cancelled) navigate({ to: "/two-step", replace: true });
        return;
      }
      if (!cancelled) setStaff(current);
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  const decision = staff ? accessDecision(staff.roles, path) : "allow";
  // Planned screens show their own "not built yet" placeholder; only real blocks go to access-denied.
  const allowed = staff ? decision !== "denied" : false;

  // 2. Redirect when the role can't visit this path
  useEffect(() => {
    if (staff && !allowed) {
      navigate({ to: "/access-denied", search: { from: path }, replace: true });
    }
  }, [staff, allowed, path, navigate]);

  if (!staff) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
          Loading workspace…
        </div>
      </div>
    );
  }

  // Client-side guard only; server-side authorization (RLS) is the source of truth.
  if (!allowed) return null;

  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
