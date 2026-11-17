import { createFileRoute, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { getTwoStepState, isAuthed, loadStaff, needsTwoStep, type Staff } from "@/lib/auth";
import { ScreenLockGate } from "@/features/screen-lock/ScreenLock";
import { hasPin } from "@/lib/api/screen-lock";
import { canVisitAny, landingFor } from "@/lib/operations";

export const Route = createFileRoute("/_shell")({ component: ShellLayout });

function ShellLayout() {
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [staff, setStaff] = useState<Staff | null>(null);
  const [lockEnabled, setLockEnabled] = useState(false);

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
      // First time here: choose a PIN once. If the lock is not installed yet, or the check
      // fails, carry on without it (the app must work for everyone).
      let pinState: boolean | null = null;
      try {
        pinState = await hasPin();
      } catch {
        pinState = null;
      }
      if (pinState === false) {
        if (!cancelled) navigate({ to: "/choose-pin", replace: true });
        return;
      }
      if (cancelled) return;
      setLockEnabled(pinState === true);
      setStaff(current);
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  const allowed = staff ? canVisitAny(staff.roles, path) || path === "/access-denied" : false;

  // 2. Redirect when the role can't visit this path
  useEffect(() => {
    if (staff && !allowed) {
      navigate({
        to: path.startsWith("/finance") ? "/access-denied" : landingFor(staff.role),
        replace: true,
      });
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
    <ScreenLockGate staff={staff} enabled={lockEnabled}>
      <AppShell>
        <Outlet />
      </AppShell>
    </ScreenLockGate>
  );
}
