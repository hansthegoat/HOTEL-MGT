import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { ChevronRight, LogOut, MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { groupedNav, mobileTabsFor, staffNav, type NavItem } from "./nav";
import { getStaff, signOut } from "@/lib/auth";
import { Avatar } from "./UserMenu";

const bare = (to: string) => to.split("?")[0] ?? to;
/** The item whose address matches the most of the current page ("/finance/payments" lights Payments, not Money). */
function bestMatch(items: NavItem[], path: string) {
  const matches = (to: string) => (bare(to) === "/" ? path === "/" : path === bare(to) || path.startsWith(`${bare(to)}/`));
  return items.filter((i) => matches(i.to)).sort((a, b) => bare(b.to).length - bare(a.to).length)[0]?.to;
}

/** Tab item: navy tint for the page you are on (icon lightly filled, word bolder), grey for the rest. */
const tabClass = (on: boolean) =>
  cn(
    "flex h-full w-full select-none flex-col items-center justify-center gap-[3px] text-[12px] leading-none transition-colors duration-150",
    "[&>svg]:transition-transform [&>svg]:duration-100 [&>svg]:ease-out active:[&>svg]:scale-[0.88] active:opacity-70",
    on ? "font-semibold text-accent" : "font-medium text-subtle",
  );

export function MobileNav({
  moreOpen,
  setMoreOpen,
}: {
  moreOpen: boolean;
  setMoreOpen: (o: boolean) => void;
}) {
  const me = getStaff();
  const navigate = useNavigate();
  // Three tabs plus More, so the words never get cut off on a small phone
  const tabs = mobileTabsFor(me.role, me.roles);
  const items = staffNav();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const activeTab = bestMatch(tabs, path);
  const activeItem = bestMatch(items, path);
  const inMore = !activeTab;
  return (
    <>
      <nav aria-label="Primary" className="tab-material fixed inset-x-0 bottom-0 z-30 pb-safe">
        <ul className="grid h-[56px] grid-cols-4">
          {tabs.map((t) => {
            const on = t.to === activeTab;
            return (
              <li key={t.to}>
                <Link to={t.to} aria-current={on ? "page" : undefined} className={tabClass(on)}>
                  <t.icon className="size-6" strokeWidth={on ? 2.1 : 1.7} fill={on ? "currentColor" : "none"} fillOpacity={on ? 0.14 : 0} aria-hidden />
                  {t.title}
                </Link>
              </li>
            );
          })}
          <li>
            <button type="button" onClick={() => setMoreOpen(true)} aria-haspopup="dialog" className={tabClass(inMore)}>
              <MoreHorizontal className="size-6" strokeWidth={inMore ? 2.4 : 1.9} aria-hidden />
              More
            </button>
          </li>
        </ul>
      </nav>
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[88dvh] gap-0 overflow-y-auto overscroll-contain rounded-t-[20px] border-t-0 bg-background px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+20px)]"
        >
          <div aria-hidden className="mx-auto mb-2 h-[5px] w-9 rounded-full bg-[var(--brand-grey)]" />
          <SheetHeader className="px-1 pb-3">
            <SheetTitle className="text-[20px]">Menu</SheetTitle>
            <SheetDescription className="sr-only">Every page you can open, and your account.</SheetDescription>
          </SheetHeader>

          {/* Who is signed in: opens My account */}
          <Link
            to="/account"
            onClick={() => setMoreOpen(false)}
            className="press-row flex min-h-[68px] items-center gap-3.5 rounded-2xl bg-card px-4 py-3"
          >
            <Avatar name={me.name} className="size-11 border-0 bg-[var(--shell)] text-[14px] text-white" />
            <span className="min-w-0 flex-1 leading-tight">
              <b className="block truncate text-[16px] font-semibold">{me.name}</b>
              <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">{me.roles.join(" · ")}</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-subtle" strokeWidth={2} aria-hidden />
          </Link>

          {groupedNav(items).map((g, gi) => (
            <section key={g.label || gi} className="mt-6" aria-label={g.label || "Pages"}>
              {g.label && <h3 className="px-4 pb-1.5 text-[13px] font-semibold text-muted-foreground">{g.label}</h3>}
              <ul className="inset-rows overflow-hidden rounded-2xl bg-card">
                {g.items.map((n) => {
                  const on = n.to === activeItem;
                  return (
                    <li key={n.to}>
                      <Link
                        to={n.to}
                        onClick={() => setMoreOpen(false)}
                        aria-current={on ? "page" : undefined}
                        className={cn(
                          "press-row flex h-12 items-center gap-3.5 px-4 text-[16px]",
                          on && "bg-hover font-semibold",
                        )}
                      >
                        <n.icon className="size-[22px] shrink-0 text-accent" strokeWidth={on ? 2.1 : 1.8} aria-hidden />
                        <span className="min-w-0 flex-1 truncate">{n.title}</span>
                        <ChevronRight className="size-[18px] shrink-0 text-subtle" strokeWidth={2} aria-hidden />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}

          <div className="mt-6 overflow-hidden rounded-2xl bg-card">
            <button
              type="button"
              onClick={async () => {
                setMoreOpen(false);
                await signOut();
                navigate({ to: "/login", replace: true });
              }}
              className="press-row flex h-12 w-full cursor-pointer items-center gap-3.5 px-4 text-left text-[16px]"
            >
              <LogOut className="size-[22px] shrink-0" strokeWidth={1.8} aria-hidden />
              Sign out
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
