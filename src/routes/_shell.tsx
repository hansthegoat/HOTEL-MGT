import { createFileRoute, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { getTwoStepState, isAuthed, loadStaff, needsTwoStep, type Staff } from "@/lib/auth";
import { QuickLock } from "@/features/account/QuickLock";
import { ALWAYS_ALLOWED_PATHS, redirectSearch } from "@/features/auth/redirect";
import { accessDecision } from "@/components/system/access";
import { Skeleton } from "@/components/shared/Skeleton";

export const Route = createFileRoute("/_shell")({ component: ShellLayout });

function ShellLayout() {
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const searchStr = useRouterState({ select: (s) => s.location.searchStr });
  const [staff, setStaff] = useState<Staff | null>(null);

  // 1. Load the signed-in staff profile once. Children only render after this,
  //    so synchronous getStaff() calls inside the shell are safe.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!(await isAuthed())) {
        if (!cancelled) navigate({ to: "/login", search: redirectSearch(path, searchStr), replace: true });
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
        if (!cancelled) navigate({ to: "/two-step", search: redirectSearch(path, searchStr), replace: true });
        return;
      }
      if (!cancelled) setStaff(current);
    })();
    return () => {
      cancelled = true;
    };
    // Runs once on open: the path it saw is the one to come back to
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  const decision = staff ? accessDecision(staff.roles, path) : "allow";
  // Planned screens show their own "not built yet" placeholder; only real blocks go to access-denied.
  const allowed = staff
    ? decision !== "denied" || path === "/access-denied" || ALWAYS_ALLOWED_PATHS.includes(path)
    : false;

  // 2. Redirect when the role can't visit this path
  useEffect(() => {
    if (staff && !allowed) {
      navigate({ to: "/access-denied", search: { from: path }, replace: true });
    }
  }, [staff, allowed, path, navigate]);

  if (!staff) {
    return (
      // The shell's own shape while the profile loads: navy rail, search bar, page blocks
      <div className="flex min-h-dvh w-full bg-background" role="status">
        <span className="sr-only">Loading</span>
        <div aria-hidden className="surface-brand hidden h-dvh shrink-0 md:block md:w-[92px] lg:w-[248px]" />
        <div aria-hidden className="mx-auto w-full max-w-[1440px] flex-1 space-y-5 px-4 pt-5 md:px-6 lg:px-8">
          <Skeleton className="h-11 w-full max-w-[420px] rounded-xl" />
          <Skeleton className="h-9 w-48" />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[120px] rounded-2xl" />
            ))}
          </div>
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      </div>
    );
  }

  // Client-side guard only; server-side authorization (RLS) is the source of truth.
  if (!allowed) return null;

  return (
    // Locks the screen (or signs out) when idle; while locked the shell and page are not rendered at all
    <QuickLock staff={staff}>
      <AppShell>
        <Outlet />
      </AppShell>
    </QuickLock>
  );
}
