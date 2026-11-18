import { Link, useRouterState } from "@tanstack/react-router";
import { LayoutGrid, ConciergeBell, CalendarDays, MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { staffNav } from "./nav";
import { getStaff } from "@/lib/auth";
import { UserMenu } from "./UserMenu";

const tabs = [
  { title: "Home", to: "/", icon: LayoutGrid },
  { title: "Today", to: "/front-desk", icon: ConciergeBell },
  { title: "Calendar", to: "/calendar", icon: CalendarDays },
] as const;

export function MobileNav({
  moreOpen,
  setMoreOpen,
}: {
  moreOpen: boolean;
  setMoreOpen: (o: boolean) => void;
}) {
  // At most three tabs plus "More", so labels never get cut off on a small phone
  const shownTabs = (["Manager", "Owner"].includes(getStaff().role) ? [...tabs] : staffNav()).slice(0, 3);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const active = (to: string) => (to === "/" ? path === "/" : path.startsWith(to));
  const inMore = !shownTabs.some((t) => active(t.to));
  return (
    <>
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card pb-safe shadow-[0_-1px_3px_rgb(16_24_40/0.04)]"
      >
        <ul className="grid h-14 grid-cols-4">
          {shownTabs.map((t) => (
            <li key={t.to}>
              <Link
                to={t.to}
                className={cn(
                  "relative flex h-full w-full flex-col items-center justify-center gap-0.5 text-[12px] [-webkit-tap-highlight-color:transparent] transition-colors duration-150 [&>svg]:transition-transform [&>svg]:duration-150 [&>svg]:ease-out active:[&>svg]:scale-[0.9]",
                  active(t.to) ? "font-semibold text-[var(--brand-maroon)] before:absolute before:inset-x-5 before:top-0 before:h-[3px] before:rounded-b-full before:bg-[var(--brand-maroon)]" : "text-muted-foreground",
                )}
              >
                <t.icon className="size-[22px]" strokeWidth={active(t.to) ? 2 : 1.6} />
                {t.title}
              </Link>
            </li>
          ))}
          <li>
            <button
              onClick={() => setMoreOpen(true)}
              className={cn(
                "relative flex h-full w-full flex-col items-center justify-center gap-0.5 text-[12px] [-webkit-tap-highlight-color:transparent] transition-colors duration-150 [&>svg]:transition-transform [&>svg]:duration-150 [&>svg]:ease-out active:[&>svg]:scale-[0.9]",
                inMore ? "font-semibold text-[var(--brand-maroon)] before:absolute before:inset-x-5 before:top-0 before:h-[3px] before:rounded-b-full before:bg-[var(--brand-maroon)]" : "text-muted-foreground",
              )}
            >
              <MoreHorizontal className="size-[22px]" strokeWidth={inMore ? 2 : 1.6} />
              More
            </button>
          </li>
        </ul>
      </nav>
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[85dvh] overflow-y-auto rounded-t-2xl pb-[calc(env(safe-area-inset-bottom)+16px)]"
        >
          <div aria-hidden className="mx-auto -mt-2 mb-1 h-1 w-10 rounded-full bg-[var(--brand-grey)]/60" />
          <SheetHeader>
            <SheetTitle>Menu</SheetTitle>
          </SheetHeader>
          <ul className="mt-2 grid grid-cols-1">
            {staffNav().map((n) => (
              <li key={n.to}>
                <Link
                  to={n.to}
                  onClick={() => setMoreOpen(false)}
                  className={cn(
                    "flex h-12 items-center gap-3 rounded-lg px-3 text-[15px] transition-[background-color,transform] duration-150 ease-out hover:bg-hover active:scale-[0.98] active:bg-hover",
                    active(n.to) && "bg-[var(--ochre-tint)] font-semibold text-foreground ring-1 ring-[var(--ochre)]/50",
                  )}
                >
                  <n.icon className="size-5" strokeWidth={1.75} aria-hidden /> {n.title}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-2 border-t border-border pt-2">
            <UserMenu variant="card" />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
