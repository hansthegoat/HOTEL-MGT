import { Link, useRouterState } from "@tanstack/react-router";
import { LayoutGrid, ConciergeBell, CalendarDays, MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { staffNav } from "./nav";
import { getStaff } from "@/lib/auth";
import { UserMenu } from "./UserMenu";

const tabs = [
  { title: "Home", to: "/", icon: LayoutGrid },
  { title: "Front Desk", to: "/front-desk", icon: ConciergeBell },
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
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background pb-safe"
      >
        <ul className="grid h-14 grid-cols-4">
          {shownTabs.map((t) => (
            <li key={t.to}>
              <Link
                to={t.to}
                className={cn(
                  "flex h-full flex-col items-center justify-center gap-0.5 text-[11px]",
                  active(t.to) ? "text-accent" : "text-muted-foreground",
                )}
              >
                <t.icon className="size-5" strokeWidth={1.5} />
                {t.title}
              </Link>
            </li>
          ))}
          <li>
            <button
              onClick={() => setMoreOpen(true)}
              className={cn(
                "flex h-full w-full flex-col items-center justify-center gap-0.5 text-[11px]",
                inMore ? "text-accent" : "text-muted-foreground",
              )}
            >
              <MoreHorizontal className="size-5" strokeWidth={1.5} />
              More
            </button>
          </li>
        </ul>
      </nav>
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent
          side="bottom"
          className="rounded-t-xl pb-[calc(env(safe-area-inset-bottom)+16px)]"
        >
          <SheetHeader>
            <SheetTitle className="font-serif text-[22px] font-normal">Menu</SheetTitle>
          </SheetHeader>
          <ul className="mt-2 grid grid-cols-1">
            {staffNav().map((n) => (
              <li key={n.to}>
                <Link
                  to={n.to}
                  onClick={() => setMoreOpen(false)}
                  className={cn(
                    "flex h-11 items-center gap-3 rounded-md px-2 text-[14px] hover:bg-hover",
                    active(n.to) && "text-accent font-medium",
                  )}
                >
                  <n.icon className="size-[18px]" strokeWidth={1.5} /> {n.title}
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
